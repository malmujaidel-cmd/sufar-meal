/**
 * Meal content: drafts from uploaded Word files, review, publication, and what the public page
 * shows (the supplier's published content, else the general specification).
 */
import { and, desc, eq, isNull, ne } from "drizzle-orm";
import type { Db, DbOrTx } from "./db";
import { contents, photos } from "./db/schema";
import { ALLERGENS, MEALS } from "./catalog";
import { ai, AiUnavailable } from "./ai";
import { audit } from "./audit";
import { bumpTranslations } from "./i18n";
import { saveFile } from "./storage";
import { extractFromTables, publishProblems, readDocx, type MealData } from "./word";

export class ContentProblem extends Error {
  constructor(public problems: string[]) {
    super(problems.join(" "));
  }
}

const bySupplier = (n: number | null) => (n === null ? isNull(contents.supplierNumber) : eq(contents.supplierNumber, n));

/** Reads an uploaded Word file into a new draft. Files outside the template go to the AI reader. */
export async function draftFromWord(db: Db, adminId: string, fileName: string, bytes: Uint8Array) {
  const file = await saveFile(db, fileName, bytes, "word");
  let doc: Awaited<ReturnType<typeof readDocx>>;
  try {
    doc = await readDocx(bytes);
  } catch {
    throw new ContentProblem(["تعذّرت قراءة الملف. تأكد أنه ملف Word سليم بصيغة ‎.docx‎."]);
  }
  const ex = extractFromTables(doc.tables);
  let data: MealData = ex.data;
  let extractedBy: "template" | "ai" = "template";
  const warnings = [...ex.warnings, ...ex.errors];
  if (!ex.template) {
    try {
      const r = await ai().readMeal(doc.text);
      data = { ...data, ...r, components: r.components ?? [], nutrition: r.nutrition ?? {}, allergens: r.allergens ?? {}, notes: r.notes ?? {} } as MealData;
      extractedBy = "ai";
      warnings.splice(0, warnings.length, "الملف لا يتبع القالب، فقرأه الذكاء الاصطناعي. راجع كل قيمة مقابل الملف قبل النشر.");
    } catch (e) {
      if (!(e instanceof AiUnavailable)) throw e;
      warnings.push("الملف لا يتبع القالب، والقراءة بالذكاء الاصطناعي غير متاحة الآن. أدخل البيانات يدويًا أو استخدم القالب.");
    }
  }
  if (data.mealKey && !data.name) data.name = MEALS.find((m) => m.key === data.mealKey)!.ar;
  const [row] = await db
    .insert(contents)
    .values({
      mealKey: data.mealKey ?? "",
      supplierNumber: data.supplierNumber,
      name: data.name,
      source: data.source,
      labRef: data.labRef,
      components: data.components,
      nutrition: data.nutrition,
      allergens: data.allergens,
      notes: data.notes,
      extractedBy,
      warnings,
      fileId: file.id,
      createdBy: adminId,
    })
    .returning();
  await audit(db, adminId, "content.uploaded", { contentId: row!.id, file: fileName, extractedBy, mealKey: data.mealKey, supplierNumber: data.supplierNumber });
  return row!;
}

export const dataOf = (c: typeof contents.$inferSelect): MealData => ({
  mealKey: c.mealKey || null,
  name: c.name,
  supplierNumber: c.supplierNumber,
  source: c.source === "lab" ? "lab" : "spec",
  labRef: c.labRef,
  components: c.components,
  nutrition: c.nutrition,
  allergens: c.allergens,
  notes: c.notes,
});

export async function getContent(db: DbOrTx, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [row] = await db.select().from(contents).where(eq(contents.id, id));
  return row ?? null;
}

/** Saves the supervisor's corrections to a draft. */
export async function updateDraft(db: Db, adminId: string, id: string, data: MealData) {
  const cur = await getContent(db, id);
  if (!cur) throw new ContentProblem(["المسودة غير موجودة."]);
  if (cur.status !== "draft") throw new ContentProblem(["لا تُعدَّل إلا المسودات. ارفع ملفًا جديدًا أو انسخ المنشور إلى مسودة."]);
  await db
    .update(contents)
    .set({
      mealKey: data.mealKey ?? "",
      supplierNumber: data.supplierNumber,
      name: data.name,
      source: data.source,
      labRef: data.labRef,
      components: data.components,
      nutrition: data.nutrition,
      allergens: data.allergens,
      notes: data.notes,
      extractedBy: cur.extractedBy === "template" ? "template" : cur.extractedBy,
    })
    .where(eq(contents.id, id));
  await audit(db, adminId, "content.edited", { contentId: id });
}

/** Publishes a draft: it replaces the published content of the same meal and supplier. */
export async function publish(db: Db, adminId: string, id: string) {
  await db.transaction(async (tx) => {
    const [cur] = await tx.select().from(contents).where(eq(contents.id, id)).for("update");
    if (!cur) throw new ContentProblem(["المسودة غير موجودة."]);
    if (cur.status !== "draft") throw new ContentProblem(["هذه ليست مسودة."]);
    const problems = publishProblems(dataOf(cur));
    if (problems.length) throw new ContentProblem(problems);
    await tx
      .update(contents)
      .set({ status: "archived" })
      .where(and(eq(contents.mealKey, cur.mealKey), bySupplier(cur.supplierNumber), eq(contents.status, "published")));
    await tx.update(contents).set({ status: "published", publishedBy: adminId, publishedAt: new Date() }).where(eq(contents.id, id));
    await audit(tx, adminId, "content.published", { contentId: id, mealKey: cur.mealKey, supplierNumber: cur.supplierNumber });
  });
  bumpTranslations();
}

/** Stops showing a published content (the page falls back to the general specification). */
export async function unpublish(db: Db, adminId: string, id: string) {
  const cur = await getContent(db, id);
  if (!cur || cur.status !== "published") throw new ContentProblem(["المحتوى غير منشور."]);
  await db.update(contents).set({ status: "archived" }).where(eq(contents.id, id));
  await audit(db, adminId, "content.unpublished", { contentId: id, mealKey: cur.mealKey, supplierNumber: cur.supplierNumber });
  bumpTranslations();
}

/** A new draft copied from a published or archived content, to correct it. */
export async function copyToDraft(db: Db, adminId: string, id: string) {
  const cur = await getContent(db, id);
  if (!cur) throw new ContentProblem(["المحتوى غير موجود."]);
  const { id: _id, createdAt: _c, publishedAt: _p, publishedBy: _b, status: _s, ...rest } = cur;
  const [row] = await db.insert(contents).values({ ...rest, status: "draft", extractedBy: "manual", warnings: [], createdBy: adminId }).returning();
  await audit(db, adminId, "content.edited", { contentId: row!.id, copiedFrom: id });
  return row!;
}

export async function deleteDraft(db: Db, adminId: string, id: string) {
  const cur = await getContent(db, id);
  if (!cur || cur.status !== "draft") throw new ContentProblem(["لا تُحذف إلا المسودات."]);
  await db.delete(contents).where(eq(contents.id, id));
  await audit(db, adminId, "content.draft_deleted", { contentId: id, mealKey: cur.mealKey, supplierNumber: cur.supplierNumber });
}

export async function listContents(db: DbOrTx) {
  return db.select().from(contents).where(ne(contents.status, "archived")).orderBy(contents.mealKey, contents.supplierNumber, desc(contents.createdAt));
}

/* ------------------------------- Public view -------------------------------- */

export interface MealView {
  mealKey: string;
  content: MealData | null;
  /** true when the general specification is shown on a supplier's page. */
  fromSpec: boolean;
  photoId: string | null;
  allergens: { contains: string[]; traces: string[]; complete: boolean };
}

export function allergenSummary(a: MealData["allergens"]) {
  const contains = ALLERGENS.filter((x) => a[x.key]?.contains === true).map((x) => x.ar);
  const traces = ALLERGENS.filter((x) => a[x.key]?.contains !== true && a[x.key]?.traces === true).map((x) => x.ar);
  const complete = ALLERGENS.every((x) => a[x.key] && a[x.key]!.contains !== null);
  return { contains, traces, complete };
}

/** What the page shows for one meal: the supplier's content and photo, else the general ones. */
export async function mealView(db: DbOrTx, mealKey: string, supplier: number | null): Promise<MealView> {
  const pub = await db.select().from(contents).where(and(eq(contents.mealKey, mealKey), eq(contents.status, "published")));
  const own = supplier !== null ? pub.find((c) => c.supplierNumber === supplier) : undefined;
  const general = pub.find((c) => c.supplierNumber === null);
  const chosen = own ?? general ?? null;
  const pics = await db.select().from(photos).where(eq(photos.mealKey, mealKey)).orderBy(desc(photos.createdAt));
  const photo = (supplier !== null ? pics.find((p) => p.supplierNumber === supplier) : undefined) ?? pics.find((p) => p.supplierNumber === null);
  const content = chosen ? dataOf(chosen) : null;
  return {
    mealKey,
    content,
    fromSpec: supplier !== null && !own && !!general,
    photoId: photo?.fileId ?? null,
    allergens: content ? allergenSummary(content.allergens) : { contains: [], traces: [], complete: false },
  };
}

/* ------------------------------- Photos -------------------------------- */

export async function addPhoto(db: Db, adminId: string, mealKey: string, supplier: number | null, name: string, bytes: Uint8Array) {
  if (!MEALS.some((m) => m.key === mealKey)) throw new ContentProblem(["اختر الوجبة."]);
  if (supplier !== null && !(supplier >= 1 && supplier <= 8)) throw new ContentProblem(["رقم المورد من 1 إلى 8."]);
  const file = await saveFile(db, name, bytes, "photo");
  const [row] = await db.insert(photos).values({ mealKey, supplierNumber: supplier, fileId: file.id }).returning();
  await audit(db, adminId, "photo.added", { photoId: row!.id, mealKey, supplierNumber: supplier });
  return row!;
}

export async function removePhoto(db: Db, adminId: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return;
  const [row] = await db.delete(photos).where(eq(photos.id, id)).returning();
  if (row) await audit(db, adminId, "photo.removed", { photoId: id, mealKey: row.mealKey, supplierNumber: row.supplierNumber });
}

export async function isPhotoFile(db: DbOrTx, fileId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(fileId)) return false;
  const [row] = await db.select({ id: photos.id }).from(photos).where(eq(photos.fileId, fileId)).limit(1);
  return !!row;
}
