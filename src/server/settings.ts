import { eq } from "drizzle-orm";
import type { DbOrTx } from "./db";
import { settings } from "./db/schema";
import { DEFAULT_TAGS, LANGUAGES, type Tag } from "./catalog";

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
  /** The quick notes appear when the diner gives this many stars or fewer. */
  issueStars: number;
  /** The quick notes (see catalog.Tag). */
  tags: Tag[];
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
  issueStars: 3,
  tags: DEFAULT_TAGS,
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
  if (!(Number.isInteger(s.issueStars) && s.issueStars >= 1 && s.issueStars <= 4)) p.push("ظهور الملاحظات السريعة عند 1 إلى 4 نجوم أو أقل.");
  const keys = s.tags.map((t) => t.key);
  if (new Set(keys).size !== keys.length || keys.some((k) => !/^[a-z0-9_]{1,24}$/.test(k))) p.push("رموز الملاحظات السريعة غير صالحة أو مكررة.");
  if (s.tags.some((t) => !t.ar.trim() || t.ar.length > 60)) p.push("نص كل ملاحظة سريعة مطلوب وحتى 60 حرفًا.");
  if (!s.tags.some((t) => t.active)) p.push("فعّل ملاحظة سريعة واحدة على الأقل.");
  if (s.tags.filter((t) => t.active).length > 10) p.push("عشر ملاحظات سريعة مفعّلة على الأكثر.");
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
