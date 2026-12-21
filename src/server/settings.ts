import { eq } from "drizzle-orm";
import type { DbOrTx } from "./db";
import { settings } from "./db/schema";
import { LANGUAGES } from "./catalog";

export interface Settings {
  /** First of Ramadan, "YYYY-MM-DD" (set when the month is confirmed). */
  ramadanStart: string | null;
  days: number;
  /** Hour (Riyadh) at which the meal day changes; 12 = noon. */
  boundaryHour: number;
  /** Days per model in the rotation. */
  rotation: number;
  /** Languages translated ahead and offered in the switcher. */
  languages: string[];
  /** Other languages are machine-translated on first request (shown in English meanwhile). */
  autoTranslate: boolean;
  /** Ratings accepted outside Ramadan, marked as trial (for the closed trial). */
  trialMode: boolean;
  /** Spoiled-meal notes in the last hour, per city, that raise an alert on the dashboard. */
  damageAlert: number;
  /** Base address printed in the codes. */
  baseUrl: string;
}

export const DEFAULT_SETTINGS: Settings = {
  ramadanStart: null,
  days: 30,
  boundaryHour: 12,
  rotation: 3,
  languages: LANGUAGES.map((l) => l.code),
  autoTranslate: true,
  trialMode: false,
  damageAlert: 10,
  baseUrl: "https://m.sufar.org",
};

export function settingsProblems(s: Settings): string[] {
  const p: string[] = [];
  if (s.ramadanStart !== null && !/^\d{4}-\d{2}-\d{2}$/.test(s.ramadanStart)) p.push("تاريخ أول رمضان بصيغة سنة-شهر-يوم.");
  if (!(Number.isInteger(s.days) && s.days >= 29 && s.days <= 30)) p.push("عدد أيام رمضان 29 أو 30.");
  if (!(Number.isInteger(s.boundaryHour) && s.boundaryHour >= 0 && s.boundaryHour <= 23)) p.push("ساعة تغيّر اليوم بين 0 و23.");
  if (!(Number.isInteger(s.rotation) && s.rotation >= 1 && s.rotation <= 10)) p.push("أيام التناوب عدد صحيح بين 1 و10.");
  if (!s.languages.includes("ar") || !s.languages.includes("en")) p.push("العربية والإنجليزية ضمن اللغات دائمًا.");
  if (!(Number.isInteger(s.damageAlert) && s.damageAlert >= 1)) p.push("حد تنبيه التلف عدد صحيح موجب.");
  if (!/^https:\/\/[a-z0-9.-]+$/i.test(s.baseUrl)) p.push("العنوان الأساسي يبدأ بـ https:// دون مسار.");
  return p;
}

export async function getSettings(db: DbOrTx): Promise<Settings> {
  const [row] = await db.select().from(settings).where(eq(settings.id, 1));
  return { ...DEFAULT_SETTINGS, ...((row?.value as Partial<Settings>) ?? {}) };
}

export async function saveSettings(db: DbOrTx, s: Settings): Promise<void> {
  await db
    .insert(settings)
    .values({ id: 1, value: s as unknown as Record<string, unknown>, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.id, set: { value: s as unknown as Record<string, unknown>, updatedAt: new Date() } });
}
