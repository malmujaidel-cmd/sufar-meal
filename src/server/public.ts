/**
 * What every public request needs, computed once per request (React cache): settings, the
 * diner's language and translator, today's Ramadan day and meal model.
 */
import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { getDb } from "./db";
import { getSettings } from "./settings";
import { negotiate, readyLanguages, translateMissing, translator } from "./i18n";
import { ramadanDay } from "./day";

const g = globalThis as unknown as { __mealAutoLangs?: Set<string> };
const started = (g.__mealAutoLangs ??= new Set());
/** At most this many languages are added automatically (beyond the configured ones). */
const AUTO_MAX = 30;

export const publicContext = cache(async () => {
  const db = getDb();
  const settings = await getSettings(db);
  const jar = await cookies();
  const h = await headers();
  const ready = await readyLanguages(db);
  const { lang, wanted } = negotiate(h.get("accept-language"), jar.get("meal_lang")?.value ?? null, settings.languages, ready, settings.autoTranslate);
  // A language asked for but not translated yet is translated in the background (English meanwhile).
  const target = wanted ?? (ready.has(lang) ? null : lang);
  if (target && settings.autoTranslate && !started.has(target) && started.size < AUTO_MAX) {
    const wanted = target;
    started.add(wanted);
    after(async () => {
      try {
        await translateMissing(getDb(), wanted);
      } catch (e) {
        started.delete(wanted);
        console.error(`auto-translate ${wanted} failed:`, (e as Error).message);
      }
    });
  }
  const tr = await translator(db, lang);
  const now = new Date();
  const today = ramadanDay(now, settings.ramadanStart, settings.days, settings.boundaryHour, settings.rotation);
  return { db, settings, lang, tr, today, now, deviceId: jar.get("meal_d")?.value ?? null, savedSite: jar.get("meal_site")?.value ?? null };
});
