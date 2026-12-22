import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import ExcelJS from "exceljs";
import { close, freshDb } from "./helpers/db";
import type { Db } from "../src/server/db";
import { ratings } from "../src/server/db/schema";
import { comments, dashboard, exportRatings, myRating, processComments, RatingProblem, ratingWindow, submitRating, type RatingInput } from "../src/server/ratings";
import { DEFAULT_SETTINGS, saveSettings, settingsProblems } from "../src/server/settings";
import { DEFAULT_TAGS } from "../src/server/catalog";
import { resetLimits } from "../src/server/rate-limit";

let db: Db;
// Day 5 of Ramadan (model 2) with Ramadan starting 2027-02-08.
const DAY5 = new Date("2027-02-12T15:00:00Z");
const OUTSIDE = new Date("2027-01-01T15:00:00Z");
const input = (o: Partial<RatingInput> = {}): RatingInput => ({
  mealKey: "musalla_2",
  site: "makkah",
  supplier: 3,
  stars: 4,
  tags: [],
  comment: "",
  lang: "ar",
  deviceId: "device-aaaaaaaaaaaaaaaa",
  ip: "10.0.0.1",
  ...o,
});

before(async () => {
  db = await freshDb();
});
beforeEach(async () => {
  await db.execute(sql`DELETE FROM ratings`);
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: "2027-02-08" });
  resetLimits();
});
after(close);

test("ratings are open during Ramadan and closed outside it", async () => {
  assert.deepEqual(await ratingWindow(db, DAY5), { open: true, day: 5, test: false, model: 2 });
  assert.equal((await ratingWindow(db, OUTSIDE)).open, false);
  await assert.rejects(submitRating(db, input(), OUTSIDE), (e: unknown) => e instanceof RatingProblem && e.message === "closed");
});

test("trial mode accepts ratings outside Ramadan and marks them as trial", async () => {
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: "2027-02-08", trialMode: true });
  const { row } = await submitRating(db, input(), OUTSIDE);
  assert.equal(row.test, true);
  assert.equal(row.day, 0);
  assert.equal((await dashboard(db, {}, OUTSIDE)).total.n, 0);
  assert.equal((await dashboard(db, { test: true }, OUTSIDE)).total.n, 1);
});

test("one rating per device, meal and day: a second one edits the first", async () => {
  await submitRating(db, input({ stars: 2, comment: "بارد" }), DAY5);
  await db.execute(sql`UPDATE ratings SET comment_ar = 'بارد', category = 'taste'`);
  await submitRating(db, input({ stars: 5, comment: "بارد" }), DAY5);
  let rows = await db.select().from(ratings);
  assert.equal(rows.length, 1);
  assert.equal(rows[0]!.stars, 5);
  assert.equal(rows[0]!.category, "taste", "same comment keeps its translation");
  await submitRating(db, input({ stars: 5, comment: "ممتاز" }), DAY5);
  rows = await db.select().from(ratings);
  assert.equal(rows[0]!.commentAr, null, "a changed comment is processed again");
  // Another meal, another device or another day are separate ratings.
  await submitRating(db, input({ mealKey: "nusk_2" }), DAY5);
  await submitRating(db, input({ deviceId: "device-bbbbbbbbbbbbbbbb" }), DAY5);
  await submitRating(db, input(), new Date("2027-02-13T15:00:00Z"));
  assert.equal((await db.select().from(ratings)).length, 4);
  assert.equal((await myRating(db, "device-aaaaaaaaaaaaaaaa", "musalla_2", DAY5))?.stars, 5);
});

test("no personal data: device and address are stored only as keyed hashes", async () => {
  const { row } = await submitRating(db, input(), DAY5);
  assert.notEqual(row.deviceHash, "device-aaaaaaaaaaaaaaaa");
  assert.match(row.deviceHash, /^[0-9a-f]{64}$/);
  assert.match(row.ipHash, /^[0-9a-f]{64}$/);
  assert.ok(!JSON.stringify(row).includes("10.0.0.1"));
});

test("inputs are checked: stars, meal, city of the meal, tags, comment length, supplier", async () => {
  const bad = async (o: Partial<RatingInput>) => assert.rejects(submitRating(db, input(o), DAY5), RatingProblem);
  await bad({ stars: 0 });
  await bad({ stars: 6 });
  await bad({ mealKey: "pizza" });
  await bad({ mealKey: "nusk_1", site: "madinah" }); // Nusk meals are served in Makkah only.
  await bad({ site: "riyadh" });
  await bad({ stars: 2, tags: ["hack"] });
  await bad({ comment: "x".repeat(501) });
  await bad({ supplier: 9 });
  await bad({ deviceId: "short" });
  const ok = await submitRating(db, input({ stars: 3, supplier: null, tags: ["damaged", "damaged"] }), DAY5);
  assert.deepEqual(ok.row.tags, ["damaged"]);
  assert.equal(ok.row.supplierNumber, null);
});

test("an address is limited per hour", async () => {
  for (let i = 0; i < 300; i++) await submitRating(db, input({ deviceId: `device-${String(i).padStart(16, "0")}` }), DAY5);
  await assert.rejects(submitRating(db, input({ deviceId: "device-zzzzzzzzzzzzzzzz" }), DAY5), (e: unknown) => e instanceof RatingProblem && e.message === "limit");
  await submitRating(db, input({ deviceId: "device-zzzzzzzzzzzzzzzz", ip: "10.0.0.2" }), DAY5);
});

test("comments are translated to Arabic and given a suggested category", async () => {
  await submitRating(db, input({ comment: "The bread was spoiled" }), DAY5);
  await submitRating(db, input({ deviceId: "device-bbbbbbbbbbbbbbbb", comment: "طعم ممتاز" }), DAY5);
  assert.equal((await comments(db, {})).pending, 2);
  assert.equal(await processComments(db), 2);
  const c = await comments(db, {});
  assert.equal(c.pending, 0);
  const en = c.rows.find((r) => r.comment.startsWith("The"))!;
  assert.equal(en.category, "damaged");
  assert.ok(en.commentAr);
});

test("the dashboard counts by meal, city, supplier, day, stars and tags, and raises the spoilage alert", async () => {
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: "2027-02-08", damageAlert: 2 });
  await submitRating(db, input({ stars: 1, tags: ["damaged"] }), DAY5);
  await submitRating(db, input({ deviceId: "device-bbbbbbbbbbbbbbbb", stars: 2, tags: ["damaged", "taste"], supplier: null }), DAY5);
  await submitRating(db, input({ deviceId: "device-cccccccccccccccc", stars: 5, site: "madinah" }), DAY5);
  const d = await dashboard(db, {}, DAY5);
  assert.equal(d.total.n, 3);
  assert.equal(d.total.avg, 2.67);
  assert.equal(d.byMeal.find((m) => m.mealKey === "musalla_2" && m.site === "makkah")!.n, 2);
  assert.equal(d.byMeal.find((m) => m.mealKey === "nusk_1" && m.site === "makkah")!.n, 0);
  assert.equal(d.bySupplier.find((s) => s.supplier === null)!.name, "الرمز العام");
  // Supplier 3 serves both cities: its ratings are split by city.
  const s3 = d.bySupplier.find((s) => s.supplier === 3)!;
  assert.deepEqual(s3.sites.map((x) => [x.site, x.n, x.avg]), [["makkah", 1, 1], ["madinah", 1, 5]]);
  assert.equal(d.tags.find((t) => t.key === "damaged")!.n, 2);
  assert.deepEqual(d.alerts.map((a) => a.site), ["makkah"]);
  assert.equal((await dashboard(db, { supplier: 3 }, DAY5)).total.n, 2);
  assert.equal((await dashboard(db, { supplier: "general" }, DAY5)).total.n, 1);
  assert.equal((await dashboard(db, { site: "madinah" }, DAY5)).total.n, 1);
  assert.equal((await dashboard(db, { day: 6 }, DAY5)).total.n, 0);
});

test("the Excel export has the ratings and no device or address hashes", async () => {
  await submitRating(db, input({ comment: "جيد" }), DAY5);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await exportRatings(db, {})) as unknown as ArrayBuffer);
  const ws = wb.worksheets[0]!;
  assert.equal(ws.rowCount, 2);
  assert.equal(ws.getRow(2).getCell(3).value, "وجبة المصليات ٢");
  const all = JSON.stringify(ws.getSheetValues());
  assert.ok(!/[0-9a-f]{64}/.test(all));
});

test("quick notes belong to low ratings: kept at 3 stars or fewer, dropped at 4 or 5", async () => {
  const low = await submitRating(db, input({ stars: 3, tags: ["taste"] }), DAY5);
  assert.deepEqual(low.row.tags, ["taste"]);
  const high = await submitRating(db, input({ deviceId: "device-bbbbbbbbbbbbbbbb", stars: 4, tags: ["taste", "hack"] }), DAY5);
  assert.deepEqual(high.row.tags, [], "notes sent with 4 stars are ignored, not refused");
  // The threshold is a setting.
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: "2027-02-08", issueStars: 2 });
  const three = await submitRating(db, input({ deviceId: "device-cccccccccccccccc", stars: 3, tags: ["taste"] }), DAY5);
  assert.deepEqual(three.row.tags, []);
});

test("the quick notes come from the settings: new ones count, hidden ones are refused", async () => {
  const tags = [...DEFAULT_TAGS.map((t) => (t.key === "taste" ? { ...t, active: false } : t)), { key: "cold", ar: "الوجبة باردة", active: true, alert: true }];
  await saveSettings(db, { ...DEFAULT_SETTINGS, ramadanStart: "2027-02-08", tags, damageAlert: 1 });
  await submitRating(db, input({ stars: 2, tags: ["cold"] }), DAY5);
  await assert.rejects(submitRating(db, input({ deviceId: "device-bbbbbbbbbbbbbbbb", stars: 2, tags: ["taste"] }), DAY5), RatingProblem);
  const d = await dashboard(db, {}, DAY5);
  assert.equal(d.tags.find((t) => t.key === "cold")!.n, 1);
  assert.equal(d.tags.some((t) => t.key === "taste"), false, "a hidden note without counts is not listed");
  assert.deepEqual(d.alerts.map((a) => a.site), ["makkah"], "the alert counts the notes marked for it");
  assert.deepEqual(d.alertLabels, ["الوجبة تالفة", "الوجبة باردة"]);
});

test("the quick notes settings are checked", () => {
  const ok = { ...DEFAULT_SETTINGS };
  assert.deepEqual(settingsProblems(ok), []);
  assert.ok(settingsProblems({ ...ok, issueStars: 5 }).length);
  assert.ok(settingsProblems({ ...ok, tags: [...ok.tags, { ...ok.tags[0]! }] }).length, "duplicate key");
  assert.ok(settingsProblems({ ...ok, tags: [{ key: "x", ar: " ", active: true, alert: false }] }).length, "empty label");
  assert.ok(settingsProblems({ ...ok, tags: ok.tags.map((t) => ({ ...t, active: false })) }).length, "none active");
  assert.ok(settingsProblems({ ...ok, tags: [{ key: "bad key'", ar: "x", active: true, alert: false }] }).length, "unsafe key");
});
