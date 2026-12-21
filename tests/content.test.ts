import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { admin, close, freshDb } from "./helpers/db";
import type { Db } from "../src/server/db";
import { auditLog, contents } from "../src/server/db/schema";
import { ContentProblem, copyToDraft, dataOf, draftFromWord, mealView, publish, unpublish, updateDraft } from "../src/server/content";
import { ALLERGENS } from "../src/server/catalog";
import { sql } from "drizzle-orm";

let db: Db;
let adminId: string;
const spec = (k: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "templates", `مواصفة-${k}.docx`)));
const answered = (contains: string[] = []) => Object.fromEntries(ALLERGENS.map((a) => [a.key, { contains: contains.includes(a.key), traces: false }]));

before(async () => {
  db = await freshDb();
  adminId = (await admin(db)).id;
});
after(close);

async function publishedSpec(key: string, supplier: number | null = null, contains: string[] = ["gluten"]) {
  const d = await draftFromWord(db, adminId, `${key}.docx`, spec(key));
  await updateDraft(db, adminId, d.id, { ...dataOf(d), supplierNumber: supplier, allergens: answered(contains) });
  await publish(db, adminId, d.id);
  return d.id;
}

test("a Word file becomes a draft; publication waits for every allergen answer", async () => {
  const d = await draftFromWord(db, adminId, "m1.docx", spec("musalla_1"));
  assert.equal(d.status, "draft");
  assert.equal(d.extractedBy, "template");
  assert.equal(d.mealKey, "musalla_1");
  await assert.rejects(publish(db, adminId, d.id), (e: unknown) => e instanceof ContentProblem && e.problems.some((p) => p.includes("مسبّبات الحساسية")));
});

test("publishing replaces the published content of the same meal and supplier", async () => {
  const first = await publishedSpec("musalla_2");
  const second = await publishedSpec("musalla_2");
  const rows = await db.select().from(contents).where(sql`${contents.mealKey} = 'musalla_2'`);
  assert.equal(rows.find((r) => r.id === first)!.status, "archived");
  assert.equal(rows.find((r) => r.id === second)!.status, "published");
  assert.equal(rows.filter((r) => r.status === "published").length, 1);
});

test("a supplier page shows the specification until the supplier has its own content", async () => {
  await publishedSpec("nusk_1", null, ["gluten", "sesame"]);
  let v = await mealView(db, "nusk_1", 3);
  assert.equal(v.fromSpec, true);
  assert.deepEqual(v.allergens.contains, ["الغلوتين (القمح والشعير والشوفان)", "السمسم"]);
  const own = await publishedSpec("nusk_1", 3, ["milk"]);
  v = await mealView(db, "nusk_1", 3);
  assert.equal(v.fromSpec, false);
  assert.deepEqual(v.allergens.contains, ["الحليب ومشتقاته"]);
  // Another supplier and the general code still see the specification.
  assert.equal((await mealView(db, "nusk_1", 4)).fromSpec, true);
  assert.equal((await mealView(db, "nusk_1", null)).allergens.contains.length, 2);
  await unpublish(db, adminId, own);
  assert.equal((await mealView(db, "nusk_1", 3)).fromSpec, true);
});

test("without any published content the page has nothing to show", async () => {
  const v = await mealView(db, "nusk_3", null);
  assert.equal(v.content, null);
  assert.equal(v.allergens.complete, false);
});

test("published content is not edited in place: it is copied to a new draft", async () => {
  const id = await publishedSpec("musalla_3");
  await assert.rejects(updateDraft(db, adminId, id, { ...dataOf((await db.select().from(contents).where(sql`${contents.id} = ${id}`))[0]!), name: "x" }), ContentProblem);
  const copy = await copyToDraft(db, adminId, id);
  assert.equal(copy.status, "draft");
  assert.equal(copy.mealKey, "musalla_3");
});

test("a file outside the template goes to the AI reader and is flagged for review", async () => {
  const { Document, Packer, Paragraph } = await import("docx");
  const buf = await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph("وجبة فيها تمر وماء ولبن")] }] }));
  const d = await draftFromWord(db, adminId, "free.docx", new Uint8Array(buf));
  assert.equal(d.extractedBy, "ai");
  assert.ok(d.warnings.some((w) => w.includes("الذكاء الاصطناعي")));
});

test("only Word files are accepted, and every action is in the append-only audit log", async () => {
  await assert.rejects(draftFromWord(db, adminId, "x.docx", new TextEncoder().encode("not a zip")), /Word/);
  const n = await db.select({ n: sql<number>`count(*)::int` }).from(auditLog);
  assert.ok(n[0]!.n > 5);
  const refused = (e: unknown) => /append-only/.test(String((e as { cause?: Error }).cause?.message ?? e));
  await assert.rejects(db.execute(sql`UPDATE audit_log SET action = 'x'`), refused);
  await assert.rejects(db.execute(sql`DELETE FROM audit_log`), refused);
});
