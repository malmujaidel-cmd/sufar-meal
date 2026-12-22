/**
 * Languages: choosing the diner's language, looking texts up, and translating what is missing.
 *
 * The Arabic text is the source and the key. English interface texts are built in (catalog.UI);
 * everything else lives in the translations table: "machine" (AI, not yet reviewed) or
 * "reviewed" (checked by a person). Texts about allergens and health are marked so the
 * supervisor reviews them first.
 */
import { createHash } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import type { DbOrTx } from "./db";
import { contents, translations } from "./db/schema";
import { ALLERGENS, HEALTH_TEXTS, LANGUAGES, MEALS, NUTRIENTS, NOTE_FIELDS, SITES, UI } from "./catalog";
import { getSettings } from "./settings";
import { ai } from "./ai";

export const hashOf = (s: string) => createHash("sha256").update(s.normalize("NFC")).digest("hex");
const KNOWN = new Set<string>(LANGUAGES.map((l) => l.code));
export const langName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;

/** A language tag reduced to the part we translate by ("pt-BR" → "pt"; "zh-Hant" kept). */
export function baseLang(tag: string): string {
  const t = tag.trim().toLowerCase();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(t)) return "";
  if (t.startsWith("zh-hant") || t === "zh-tw" || t === "zh-hk") return "zh-Hant";
  return t.split("-")[0]!;
}

/**
 * The language to show: the one chosen on the page (cookie) if valid, else the first of the
 * phone's languages (Accept-Language, by weight) that is offered or already translated, else
 * the first one at all when auto-translation is on (served in English until it is ready).
 */
export function negotiate(acceptLanguage: string | null, chosen: string | null, offered: string[], available: Set<string>, auto: boolean): { lang: string; wanted: string | null } {
  if (chosen && (offered.includes(chosen) || available.has(chosen))) return { lang: chosen, wanted: null };
  const prefs = (acceptLanguage ?? "")
    .split(",")
    .map((part, i) => {
      const [tag = "", ...params] = part.trim().split(";");
      const q = Number(params.find((p) => p.trim().startsWith("q="))?.split("=")[1] ?? 1);
      return { lang: baseLang(tag), q: Number.isFinite(q) ? q : 0, i };
    })
    .filter((p) => p.lang && p.q > 0)
    .sort((a, b) => b.q - a.q || a.i - b.i);
  for (const p of prefs) if (offered.includes(p.lang) || available.has(p.lang)) return { lang: p.lang, wanted: null };
  const first = prefs[0]?.lang ?? null;
  if (first && auto && !KNOWN.has(first)) return { lang: "en", wanted: first };
  return { lang: prefs.length ? "en" : "ar", wanted: null };
}

/* ------------------------------- Lookup -------------------------------- */

interface LangMap {
  version: number;
  texts: Map<string, { text: string; machine: boolean }>;
}
const g = globalThis as unknown as { __mealI18n?: { version: number; maps: Map<string, LangMap> } };
const store = (g.__mealI18n ??= { version: 1, maps: new Map() });
/** Call after any change to translations or published content. */
export const bumpTranslations = () => {
  store.version++;
};

async function loadLang(db: DbOrTx, lang: string): Promise<LangMap> {
  const hit = store.maps.get(lang);
  if (hit && hit.version === store.version) return hit;
  const rows = await db.select({ h: translations.sourceHash, text: translations.text, status: translations.status }).from(translations).where(eq(translations.lang, lang));
  const map: LangMap = { version: store.version, texts: new Map(rows.map((r) => [r.h, { text: r.text, machine: r.status !== "reviewed" }])) };
  store.maps.set(lang, map);
  return map;
}

export interface Translator {
  lang: string;
  rtl: boolean;
  t: (ar: string) => string;
  /** true once a shown text came from an unreviewed machine translation. */
  machineUsed: () => boolean;
}

export async function translator(db: DbOrTx, lang: string): Promise<Translator> {
  const rtl = ["ar", "ur", "fa", "he", "ps", "sd", "ug", "ckb", "dv", "yi"].includes(lang);
  if (lang === "ar") return { lang, rtl, t: (s) => s, machineUsed: () => false };
  const own = await loadLang(db, lang);
  const en = lang === "en" ? own : await loadLang(db, "en");
  let machine = false;
  const t = (ar: string) => {
    if (!ar) return ar;
    const h = hashOf(ar);
    const hit = own.texts.get(h);
    if (hit) {
      if (hit.machine) machine = true;
      return hit.text;
    }
    if (lang === "en" && UI[ar]) return UI[ar]!;
    const e = en.texts.get(h);
    if (e) {
      if (e.machine) machine = true;
      return e.text;
    }
    return UI[ar] ?? ar;
  };
  return { lang, rtl, t, machineUsed: () => machine };
}

/* ------------------------------- Sources and translation -------------------------------- */

export interface Source {
  text: string;
  kind: "ui" | "health" | "allergen" | "content";
}

/** Every text the diner may see: the interface and the published meal content. */
export async function sources(db: DbOrTx): Promise<Source[]> {
  const out = new Map<string, Source["kind"]>();
  const add = (text: string, kind: Source["kind"]) => {
    const s = text.trim();
    if (s && !out.has(s)) out.set(s, kind);
  };
  for (const a of ALLERGENS) add(a.ar, "allergen");
  for (const s of HEALTH_TEXTS) add(s, "health");
  for (const k of Object.keys(UI)) add(k, "ui");
  for (const m of MEALS) add(m.ar, "ui");
  for (const s of SITES) add(s.ar, "ui");
  for (const t of (await getSettings(db)).tags) if (t.active) add(t.ar, "ui");
  for (const n of NUTRIENTS) {
    add(n.ar, "ui");
    add(n.unit, "ui");
  }
  for (const f of NOTE_FIELDS) add(f.label, "ui");
  const published = await db.select().from(contents).where(eq(contents.status, "published"));
  for (const c of published) {
    add(c.name, "content");
    for (const comp of c.components) {
      add(comp.name, "content");
      add(comp.portion, "content");
      add(comp.note, "content");
    }
    for (const v of Object.values(c.notes)) add(v, "content");
  }
  return [...out].map(([text, kind]) => ({ text, kind }));
}

/** Translate what is missing in one language (machine status). Returns how many were added. */
export async function translateMissing(db: DbOrTx, lang: string, batch = 60): Promise<number> {
  if (lang === "ar") return 0;
  const all = await sources(db);
  const have = new Set(
    (await db.select({ h: translations.sourceHash }).from(translations).where(eq(translations.lang, lang))).map((r) => r.h),
  );
  const missing = all.filter((s) => !have.has(hashOf(s.text)) && !(lang === "en" && UI[s.text]));
  let added = 0;
  for (let i = 0; i < missing.length; i += batch) {
    const part = missing.slice(i, i + batch);
    const out = await ai().translate(
      part.map((p) => p.text),
      lang,
    );
    await db
      .insert(translations)
      .values(part.map((p, j) => ({ lang, sourceHash: hashOf(p.text), source: p.text, kind: p.kind, text: out[j] || p.text, status: "machine" })))
      .onConflictDoNothing();
    added += part.length;
  }
  bumpTranslations();
  return added;
}

/** Coverage of one language: how many of the sources are translated, and reviewed. */
export async function coverage(db: DbOrTx, lang: string) {
  const all = await sources(db);
  if (lang === "ar") return { total: all.length, translated: all.length, reviewed: all.length, healthPending: 0 };
  const rows = await db.select().from(translations).where(eq(translations.lang, lang));
  const by = new Map(rows.map((r) => [r.sourceHash, r]));
  let translated = 0;
  let reviewed = 0;
  let healthPending = 0;
  for (const s of all) {
    const r = by.get(hashOf(s.text));
    const builtIn = lang === "en" && !!UI[s.text];
    if (r || builtIn) translated++;
    if (r?.status === "reviewed" || (builtIn && !r)) reviewed++;
    else if ((s.kind === "health" || s.kind === "allergen") && !(builtIn && !r)) healthPending++;
  }
  return { total: all.length, translated, reviewed, healthPending };
}

/** Languages that have a translation of every interface text (usable without falling back). */
export async function readyLanguages(db: DbOrTx): Promise<Set<string>> {
  const ui = Object.keys(UI).map(hashOf);
  const rows = await db.select({ lang: translations.lang, h: translations.sourceHash }).from(translations).where(inArray(translations.sourceHash, ui));
  const count = new Map<string, number>();
  for (const r of rows) count.set(r.lang, (count.get(r.lang) ?? 0) + 1);
  return new Set(["ar", "en", ...[...count].filter(([, n]) => n >= ui.length).map(([l]) => l)]);
}

export async function saveTranslation(db: DbOrTx, lang: string, source: string, text: string, reviewedBy: string | null) {
  const h = hashOf(source);
  const [cur] = await db.select().from(translations).where(and(eq(translations.lang, lang), eq(translations.sourceHash, h)));
  const status = reviewedBy ? "reviewed" : "machine";
  if (cur) await db.update(translations).set({ text, status, reviewedBy, updatedAt: new Date() }).where(eq(translations.id, cur.id));
  else {
    const kind: Source["kind"] = ALLERGENS.some((a) => a.ar === source) ? "allergen" : HEALTH_TEXTS.has(source) ? "health" : UI[source] ? "ui" : "content";
    await db.insert(translations).values({ lang, sourceHash: h, source, kind, text, status, reviewedBy });
  }
  bumpTranslations();
}
