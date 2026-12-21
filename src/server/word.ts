/**
 * Reading the meal Word template (templates/قالب-بيانات-الوجبة.docx) by rules.
 *
 * The tables are found by their labels, not their position: the meal table (رمز الوجبة …), the
 * components (الصنف | الحصة | ملاحظة), the nutrition table (العنصر | القيمة), the allergens
 * (المسبّب | يحتوي | قد يحتوي آثارًا) and the notes (الحفظ …). A file that does not follow the
 * template goes to the AI reader instead (ai.ts), and its result is marked for review.
 */
import JSZip from "jszip";
import { ALLERGENS, MEALS, NOTE_FIELDS, NUTRIENTS } from "./catalog";
import type { AllergenAnswer, Component, NutrientValue } from "./db/schema";

export interface MealData {
  mealKey: string | null;
  name: string;
  supplierNumber: number | null;
  source: "spec" | "lab";
  labRef: string;
  components: Component[];
  nutrition: Record<string, NutrientValue>;
  allergens: Record<string, AllergenAnswer>;
  notes: Record<string, string>;
}

export interface Extracted {
  /** true when the template's tables were found. */
  template: boolean;
  data: MealData;
  /** Problems that block publication until corrected. */
  errors: string[];
  /** Points to check. */
  warnings: string[];
}

const decode = (s: string) =>
  s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&");

/** Text of an XML fragment: <w:t> runs, paragraphs separated by a space. */
function textOf(xml: string): string {
  const paras = xml.split(/<\/w:p>/);
  return paras
    .map((p) => [...p.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>/g)].map((m) => decode(m[1] ?? "")).join(""))
    .filter((s) => s.trim())
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Tables (rows of cell texts) and the whole text of a .docx. */
export async function readDocx(bytes: Uint8Array): Promise<{ tables: string[][][]; text: string }> {
  const zip = await JSZip.loadAsync(bytes);
  const xml = await zip.file("word/document.xml")?.async("string");
  if (!xml) throw new Error("الملف ليس ملف Word صالحًا (لا يحتوي document.xml).");
  const tables: string[][][] = [];
  for (const t of xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) ?? []) {
    const rows: string[][] = [];
    for (const r of t.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g) ?? []) {
      rows.push((r.match(/<w:tc>[\s\S]*?<\/w:tc>/g) ?? []).map(textOf));
    }
    tables.push(rows);
  }
  return { tables, text: textOf(xml) };
}

/** Arabic-Indic and Persian digits, Arabic decimal separator. */
export const westernDigits = (s: string) =>
  s.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0)).replace(/٫/g, ".").replace(/٬/g, ",");
const norm = (s: string) => westernDigits(s).replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/\s+/g, " ").trim();
const same = (a: string, b: string) => norm(a) === norm(b);
const starts = (a: string, b: string) => norm(a).startsWith(norm(b));

export function parseNumber(text: string): number | null {
  const m = westernDigits(text).replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : null;
}

export function parseYesNo(text: string): boolean | null {
  const t = norm(text).toLowerCase();
  if (!t) return null;
  if (["نعم", "yes", "y", "✓", "✔", "x", "1"].includes(t)) return true;
  if (["لا", "no", "n", "✗", "0", "-"].includes(t)) return false;
  return null;
}

const empty = (): MealData => ({ mealKey: null, name: "", supplierNumber: null, source: "spec", labRef: "", components: [], nutrition: {}, allergens: {}, notes: {} });

/** The meal data from the template's tables. */
export function extractFromTables(tables: string[][][]): Extracted {
  const data = empty();
  const errors: string[] = [];
  const warnings: string[] = [];
  let found = 0;
  const kvTables = tables.filter((t) => t.some((r) => r.length >= 2 && (same(r[0] ?? "", "رمز الوجبة") || NOTE_FIELDS.some((f) => same(r[0] ?? "", f.label)))));
  for (const t of kvTables) {
    for (const r of t) {
      const [label = "", value = ""] = r;
      const v = value.trim();
      if (same(label, "رمز الوجبة")) {
        found++;
        const key = v.toLowerCase().replace(/\s+/g, "");
        if (MEALS.some((m) => m.key === key)) data.mealKey = key;
        else errors.push(`رمز الوجبة «${v}» غير معروف؛ الرموز: ${MEALS.map((m) => m.key).join("، ")}.`);
      } else if (same(label, "اسم الوجبة")) data.name = v;
      else if (same(label, "رقم المورد")) {
        const n = parseNumber(v);
        if (!v || /فارغ/.test(v)) data.supplierNumber = null;
        else if (n !== null && Number.isInteger(n) && n >= 1 && n <= 8) data.supplierNumber = n;
        else errors.push(`رقم المورد «${v}» غير صالح؛ يُترك فارغًا للمواصفة العامة أو رقم من 1 إلى 8.`);
      } else if (same(label, "مصدر القيم الغذائية")) {
        data.source = /مختبر|تحليل|lab/i.test(v) && !/او/.test(norm(v)) ? "lab" : "spec";
      } else if (same(label, "مرجع التحليل")) data.labRef = /إن كان المصدر/.test(v) ? "" : v;
      else {
        const f = NOTE_FIELDS.find((x) => same(label, x.label));
        if (f && v) data.notes[f.key] = v;
      }
    }
  }
  const comp = tables.find((t) => t[0] && t[0].some((c) => same(c, "الصنف")) && t[0].some((c) => same(c, "الحصة")));
  if (comp) {
    found++;
    const h = comp[0]!;
    const ni = h.findIndex((c) => same(c, "الصنف"));
    const pi = h.findIndex((c) => same(c, "الحصة"));
    const oi = h.findIndex((c) => same(c, "ملاحظة"));
    for (const r of comp.slice(1)) {
      const name = (r[ni] ?? "").trim();
      if (!name) continue;
      data.components.push({ name, portion: (r[pi] ?? "").trim(), note: oi >= 0 ? (r[oi] ?? "").trim() : "" });
    }
    if (!data.components.length) errors.push("جدول المكونات فارغ.");
  }
  const nut = tables.find((t) => t.some((r) => NUTRIENTS.some((n) => starts(r[0] ?? "", n.ar))) && t[0]?.some((c) => same(c, "القيمة")));
  if (nut) {
    found++;
    for (const n of NUTRIENTS) {
      const row = nut.find((r) => same(r[0] ?? "", n.label) || same((r[0] ?? "").replace(/\s*\(.*\)\s*$/, ""), n.ar));
      const text = (row?.[1] ?? "").trim();
      if (text) data.nutrition[n.key] = { text: westernDigits(text), value: parseNumber(text) };
    }
    const missing = NUTRIENTS.filter((n) => !data.nutrition[n.key]);
    if (missing.length) warnings.push(`قيم غذائية فارغة: ${missing.map((n) => n.ar).join("، ")}.`);
  }
  const alg = tables.find((t) => t[0]?.some((c) => same(c, "المسبب") || same(c, "المسبّب")));
  if (alg) {
    found++;
    const h = alg[0]!;
    const ci = h.findIndex((c) => starts(c, "يحتوي"));
    const ti = h.findIndex((c) => starts(c, "قد يحتوي"));
    for (const a of ALLERGENS) {
      const row = alg.find((r) => same(r[0] ?? "", a.label) || starts(r[0] ?? "", a.ar.split(" (")[0]!));
      const contains = parseYesNo(row?.[ci] ?? "");
      const traces = ti >= 0 ? parseYesNo(row?.[ti] ?? "") : null;
      data.allergens[a.key] = { contains, traces };
    }
    const blank = ALLERGENS.filter((a) => data.allergens[a.key]?.contains === null);
    if (blank.length) errors.push(`مسبّبات حساسية لم يُجب عنها (يحتوي: نعم أو لا): ${blank.map((a) => a.ar).join("، ")}.`);
  }
  if (!data.mealKey && found) errors.push("رمز الوجبة غير موجود في الملف.");
  if (!alg && found) errors.push("جدول مسبّبات الحساسية غير موجود.");
  if (!nut && found) errors.push("جدول القيم الغذائية غير موجود.");
  if (data.source === "lab" && !data.labRef) warnings.push("المصدر تحليل مختبر دون مرجع التحليل.");
  if (data.mealKey && !data.name) data.name = MEALS.find((m) => m.key === data.mealKey)!.ar;
  return { template: found >= 3, data, errors, warnings };
}

/** Validation of meal data before publication (also after manual edits). */
export function publishProblems(d: MealData): string[] {
  const p: string[] = [];
  if (!d.mealKey || !MEALS.some((m) => m.key === d.mealKey)) p.push("رمز الوجبة مطلوب.");
  if (d.supplierNumber !== null && !(d.supplierNumber >= 1 && d.supplierNumber <= 8)) p.push("رقم المورد من 1 إلى 8 أو فارغ.");
  if (!d.components.length) p.push("أضف المكونات.");
  if (!d.nutrition.kcal) p.push("السعرات مطلوبة على الأقل.");
  const blank = ALLERGENS.filter((a) => d.allergens[a.key]?.contains === null || d.allergens[a.key] === undefined);
  if (blank.length) p.push(`أجب عن كل مسبّبات الحساسية: ${blank.map((a) => a.ar).join("، ")}.`);
  return p;
}
