/**
 * Ratings from diners: one per device, meal and Ramadan day (a second rating the same day edits
 * the first). No personal data: the device cookie and the address are kept only as keyed hashes.
 * Comments are translated into Arabic and given a suggested category by the AI afterwards.
 */
import { and, desc, eq, gte, isNull, ne, sql, type SQL } from "drizzle-orm";
import ExcelJS from "exceljs";
import type { Db, DbOrTx } from "./db";
import { ratings, suppliers } from "./db/schema";
import { MEALS, SITES, mealOf, type Site, type Tag } from "./catalog";
import { ramadanDay, riyadhDate } from "./day";
import { getSettings, type Settings } from "./settings";
import { keyedHash } from "./secrets";
import { allow } from "./rate-limit";
import { ai, AiUnavailable, COMMENT_CATEGORIES } from "./ai";

export class RatingProblem extends Error {}

export const COMMENT_MAX = 500;
/** Ratings per address per hour (a mosque's Wi-Fi or a carrier's NAT puts many phones behind one). */
export const PER_ADDRESS_PER_HOUR = 300;

export interface RatingInput {
  mealKey: string;
  site: string;
  supplier: number | null;
  stars: number;
  tags: string[];
  comment: string;
  lang: string;
  deviceId: string;
  ip: string;
}

/** Whether ratings are open now, and for which day (0 = trial outside Ramadan). */
export async function ratingWindow(db: DbOrTx, now = new Date(), given?: Settings) {
  const s = given ?? (await getSettings(db));
  const d = ramadanDay(now, s.ramadanStart, s.days, s.boundaryHour, s.rotation);
  if (d.day !== null) return { open: true, day: d.day, test: false, model: d.model };
  if (s.trialMode) return { open: true, day: 0, test: true, model: null };
  return { open: false, day: null, test: false, model: null };
}

export function ratingProblems(i: RatingInput, tagKeys: string[]): string[] {
  const p: string[] = [];
  const meal = mealOf(i.mealKey);
  if (!meal) p.push("meal");
  if (!SITES.some((s) => s.key === i.site)) p.push("site");
  else if (meal && !meal.sites.includes(i.site as Site)) p.push("site");
  if (i.supplier !== null && !(Number.isInteger(i.supplier) && i.supplier >= 1 && i.supplier <= 8)) p.push("supplier");
  if (!(Number.isInteger(i.stars) && i.stars >= 1 && i.stars <= 5)) p.push("stars");
  if (i.tags.some((t) => !tagKeys.includes(t))) p.push("tags");
  if (i.comment.length > COMMENT_MAX) p.push("comment");
  if (!/^[A-Za-z0-9-]{16,64}$/.test(i.deviceId)) p.push("device");
  return p;
}

/** The device's rating of a meal today, to prefill the form. */
export async function myRating(db: DbOrTx, deviceId: string | null, mealKey: string, now = new Date()) {
  if (!deviceId) return null;
  const w = await ratingWindow(db, now);
  if (!w.open || w.day === null) return null;
  const [row] = await db
    .select()
    .from(ratings)
    .where(and(eq(ratings.deviceHash, keyedHash("device", deviceId)), eq(ratings.mealKey, mealKey), eq(ratings.day, w.day), eq(ratings.test, w.test)));
  return row ?? null;
}

/** Records (or edits the same day) a rating. Returns the row and whether its comment needs processing. */
export async function submitRating(db: Db, input: RatingInput, now = new Date()) {
  const s = await getSettings(db);
  // The quick notes belong to low ratings only: with more stars they are not shown, and not kept.
  const tags = Number(input.stars) <= s.issueStars ? [...new Set(input.tags)] : [];
  const i = { ...input, comment: input.comment.replace(/\s+/g, " ").trim(), tags };
  const problems = ratingProblems(
    i,
    s.tags.filter((t) => t.active).map((t) => t.key),
  );
  if (problems.length) throw new RatingProblem(problems.join(","));
  const w = await ratingWindow(db, now, s);
  if (!w.open || w.day === null) throw new RatingProblem("closed");
  const ipHash = keyedHash("ip", `${i.ip}|${riyadhDate(now)}`);
  if (!allow(`rate:${ipHash}`, PER_ADDRESS_PER_HOUR, 3600_000, now.getTime())) throw new RatingProblem("limit");
  const deviceHash = keyedHash("device", i.deviceId);
  const values = {
    day: w.day,
    test: w.test,
    mealKey: i.mealKey,
    site: i.site,
    supplierNumber: i.supplier,
    stars: i.stars,
    tags: i.tags,
    comment: i.comment,
    lang: i.lang.slice(0, 12),
    deviceHash,
    ipHash,
    createdAt: now,
    updatedAt: now,
  };
  const [row] = await db
    .insert(ratings)
    .values(values)
    .onConflictDoUpdate({
      target: [ratings.deviceHash, ratings.mealKey, ratings.day, ratings.test],
      set: {
        site: values.site,
        supplierNumber: values.supplierNumber,
        stars: values.stars,
        tags: values.tags,
        lang: values.lang,
        ipHash,
        updatedAt: now,
        // A changed comment is translated and classified again.
        commentAr: sql`CASE WHEN ${ratings.comment} = ${i.comment} THEN ${ratings.commentAr} ELSE NULL END`,
        category: sql`CASE WHEN ${ratings.comment} = ${i.comment} THEN ${ratings.category} ELSE NULL END`,
        comment: values.comment,
      },
    })
    .returning();
  return { row: row!, needsProcessing: !!row!.comment && row!.commentAr === null };
}

/** Translates pending comments into Arabic and suggests a category (AI). Returns how many. */
export async function processComments(db: Db, limit = 50): Promise<number> {
  const pending = await db
    .select({ id: ratings.id, comment: ratings.comment })
    .from(ratings)
    .where(and(ne(ratings.comment, ""), isNull(ratings.commentAr)))
    .orderBy(ratings.createdAt)
    .limit(limit);
  let done = 0;
  for (const p of pending) {
    try {
      const r = await ai().comment(p.comment);
      await db
        .update(ratings)
        .set({ commentAr: r.ar || p.comment, category: r.category, lang: sql`CASE WHEN ${r.lang} <> '' THEN ${r.lang} ELSE ${ratings.lang} END` })
        .where(and(eq(ratings.id, p.id), eq(ratings.comment, p.comment)));
      done++;
    } catch (e) {
      if (e instanceof AiUnavailable) break;
      throw e;
    }
  }
  return done;
}

/* ------------------------------- Dashboard -------------------------------- */

export interface RatingFilter {
  day?: number | null;
  site?: string | null;
  supplier?: number | "general" | null;
  test?: boolean;
}

function where(f: RatingFilter): SQL | undefined {
  const c: SQL[] = [eq(ratings.test, !!f.test)];
  if (f.day) c.push(eq(ratings.day, f.day));
  if (f.site) c.push(eq(ratings.site, f.site));
  if (f.supplier === "general") c.push(isNull(ratings.supplierNumber));
  else if (typeof f.supplier === "number") c.push(eq(ratings.supplierNumber, f.supplier));
  return and(...c);
}

const avg = sql<string>`round(avg(${ratings.stars})::numeric, 2)`;
const n = sql<number>`count(*)::int`;

export async function dashboard(db: DbOrTx, f: RatingFilter, now = new Date()) {
  const w = where(f);
  const [total] = await db.select({ n, avg }).from(ratings).where(w);
  const byMeal = await db.select({ mealKey: ratings.mealKey, site: ratings.site, n, avg }).from(ratings).where(w).groupBy(ratings.mealKey, ratings.site);
  const bySupplier = await db.select({ supplier: ratings.supplierNumber, n, avg }).from(ratings).where(w).groupBy(ratings.supplierNumber).orderBy(ratings.supplierNumber);
  const bySupSite = await db.select({ supplier: ratings.supplierNumber, site: ratings.site, n, avg }).from(ratings).where(w).groupBy(ratings.supplierNumber, ratings.site);
  const byDay = await db.select({ day: ratings.day, n, avg }).from(ratings).where(w).groupBy(ratings.day).orderBy(ratings.day);
  const stars = await db.select({ stars: ratings.stars, n }).from(ratings).where(w).groupBy(ratings.stars);
  const tagRows = await db
    .select({ tag: sql<string>`t.tag`, n })
    .from(sql`${ratings}, jsonb_array_elements_text(${ratings.tags}) AS t(tag)`)
    .where(w)
    .groupBy(sql`t.tag`);
  const s = await getSettings(db);
  // Keys are checked by settingsProblems (a-z, 0-9, _), so they are safe in the array literal.
  const alertKeys = s.tags.filter((t) => t.alert && /^[a-z0-9_]+$/.test(t.key)).map((t) => t.key);
  const hourAgo = new Date(now.getTime() - 3600_000);
  const damage = await db
    .select({ site: ratings.site, n })
    .from(ratings)
    .where(and(eq(ratings.test, !!f.test), gte(ratings.updatedAt, hourAgo), alertKeys.length ? sql`${ratings.tags} ?| ${sql.raw(`ARRAY[${alertKeys.map((k) => `'${k}'`).join(",")}]`)}` : sql`false`))
    .groupBy(ratings.site);
  const names = new Map((await db.select().from(suppliers)).map((r) => [r.number, r.name]));
  return {
    total: { n: total?.n ?? 0, avg: total?.avg ? Number(total.avg) : null },
    byMeal: MEALS.flatMap((m) =>
      m.sites.map((site) => {
        const r = byMeal.find((x) => x.mealKey === m.key && x.site === site);
        return { mealKey: m.key, meal: m.ar, site, siteName: SITES.find((x) => x.key === site)!.ar, n: r?.n ?? 0, avg: r?.avg ? Number(r.avg) : null };
      }),
    ),
    bySupplier: bySupplier.map((r) => ({
      supplier: r.supplier,
      name: r.supplier === null ? "الرمز العام" : names.get(r.supplier) || `المورد ${r.supplier}`,
      n: r.n,
      avg: Number(r.avg),
      // The same supplier may serve both cities: its ratings split by the city the diner chose.
      sites: SITES.map((st) => {
        const x = bySupSite.find((y) => y.supplier === r.supplier && y.site === st.key);
        return { site: st.key, n: x?.n ?? 0, avg: x?.avg ? Number(x.avg) : null };
      }),
    })),
    byDay: byDay.map((r) => ({ day: r.day, n: r.n, avg: Number(r.avg) })),
    stars: [1, 2, 3, 4, 5].map((k) => ({ stars: k, n: stars.find((x) => x.stars === k)?.n ?? 0 })),
    // Hidden notes still show while they have counts; notes removed from the settings show by key.
    tags: [
      ...s.tags.map((t) => ({ key: t.key, label: t.ar, active: t.active, n: tagRows.find((x) => x.tag === t.key)?.n ?? 0 })),
      ...tagRows.filter((x) => !s.tags.some((t) => t.key === x.tag)).map((x) => ({ key: x.tag, label: x.tag, active: false, n: x.n })),
    ].filter((t) => t.active || t.n > 0),
    alertLabels: s.tags.filter((t) => t.alert).map((t) => t.ar),
    alerts: damage.filter((d) => d.n >= s.damageAlert).map((d) => ({ site: d.site, siteName: SITES.find((x) => x.key === d.site)?.ar ?? d.site, n: d.n })),
    damageAlert: s.damageAlert,
  };
}

export async function comments(db: DbOrTx, f: RatingFilter, page = 1, size = 50) {
  const w = and(where(f), ne(ratings.comment, ""));
  const [count] = await db.select({ n }).from(ratings).where(w);
  const rows = await db
    .select()
    .from(ratings)
    .where(w)
    .orderBy(desc(ratings.updatedAt))
    .limit(size)
    .offset((Math.max(1, page) - 1) * size);
  const [pending] = await db.select({ n }).from(ratings).where(and(ne(ratings.comment, ""), isNull(ratings.commentAr)));
  return { total: count?.n ?? 0, rows, pending: pending?.n ?? 0 };
}

export const CATEGORY_LABELS: Record<(typeof COMMENT_CATEGORIES)[number], string> = {
  taste: "الطعم",
  quantity: "الكمية",
  damaged: "تلف",
  missing: "نقص صنف",
  hygiene: "النظافة",
  delay: "التأخر",
  praise: "إشادة",
  other: "أخرى",
};

/** All ratings matching the filter as an Excel file (no device or address hashes). */
export async function exportRatings(db: DbOrTx, f: RatingFilter): Promise<Buffer> {
  const rows = await db.select().from(ratings).where(where(f)).orderBy(ratings.day, ratings.createdAt);
  const names = new Map((await db.select().from(suppliers)).map((r) => [r.number, r.name]));
  const tagList = (await getSettings(db)).tags;
  const wb = new ExcelJS.Workbook();
  wb.creator = "m.sufar.org";
  const ws = wb.addWorksheet("التقييمات", { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
  ws.columns = [
    { header: "اليوم", key: "day", width: 8 },
    { header: "التاريخ والوقت (الرياض)", key: "at", width: 20 },
    { header: "الوجبة", key: "meal", width: 18 },
    { header: "المدينة", key: "site", width: 14 },
    { header: "رقم المورد", key: "supplier", width: 10 },
    { header: "المورد", key: "supplierName", width: 22 },
    { header: "النجوم", key: "stars", width: 8 },
    { header: "الملاحظات السريعة", key: "tags", width: 28 },
    { header: "التعليق", key: "comment", width: 40 },
    { header: "لغة التعليق", key: "lang", width: 10 },
    { header: "التعليق بالعربية (ترجمة آلية)", key: "commentAr", width: 40 },
    { header: "التصنيف المقترح", key: "category", width: 14 },
  ];
  const riyadh = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
  for (const r of rows)
    ws.addRow({
      day: r.day || "تجريبي",
      at: riyadh(r.updatedAt),
      meal: mealOf(r.mealKey)?.ar ?? r.mealKey,
      site: SITES.find((s) => s.key === r.site)?.ar ?? r.site,
      supplier: r.supplierNumber ?? "",
      supplierName: r.supplierNumber === null ? "الرمز العام" : names.get(r.supplierNumber) ?? "",
      stars: r.stars,
      tags: tagLabels(r.tags, tagList),
      comment: r.comment,
      lang: r.lang,
      commentAr: r.commentAr ?? "",
      category: r.category ? CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ?? r.category : "",
    });
  ws.getRow(1).font = { bold: true, name: "Arial" };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8EEF2" } };
  return Buffer.from(await wb.xlsx.writeBuffer());
}


/** The labels of a rating's quick notes, as the settings name them now. */
export const tagLabels = (keys: string[], list: Tag[]) => keys.map((k) => list.find((x) => x.key === k)?.ar ?? k).join("، ");
