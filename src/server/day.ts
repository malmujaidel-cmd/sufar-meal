/**
 * Which Ramadan day and meal model it is now (pure).
 *
 *  - Day 1 starts at the boundary hour (default 12:00 noon, Riyadh time) on the first of Ramadan
 *    set by the supervisor; each day runs until the boundary hour of the next calendar day. A
 *    scan after midnight or at suhoor counts for the previous day's iftar meal.
 *  - Models rotate every 3 days: model 1 on days 1–3, model 2 on days 4–6, model 3 on days 7–9,
 *    then again (the approved schedule).
 *  - Outside days 1..days there is no "today's meal".
 * Riyadh has no daylight saving time: UTC+3 all year.
 */
const RIYADH_OFFSET_MS = 3 * 3600_000;
const DAY_MS = 86_400_000;

export interface DayInfo {
  /** Ramadan day (1..days), or null outside Ramadan. */
  day: number | null;
  /** Meal model of the day (1..3), or null outside Ramadan. */
  model: 1 | 2 | 3 | null;
}

/** ramadanStart = "YYYY-MM-DD" (the first of Ramadan); boundaryHour = 0..23 Riyadh time. */
export function ramadanDay(now: Date, ramadanStart: string | null, days: number, boundaryHour: number, rotation = 3): DayInfo {
  if (!ramadanStart || !/^\d{4}-\d{2}-\d{2}$/.test(ramadanStart)) return { day: null, model: null };
  const startUtc = Date.parse(`${ramadanStart}T00:00:00Z`) - RIYADH_OFFSET_MS + boundaryHour * 3600_000;
  const n = Math.floor((now.getTime() - startUtc) / DAY_MS) + 1;
  if (n < 1 || n > days) return { day: null, model: null };
  const model = ((Math.floor((n - 1) / rotation) % 3) + 1) as 1 | 2 | 3;
  return { day: n, model };
}

/** The Riyadh calendar date of a moment, "YYYY-MM-DD". */
export const riyadhDate = (d: Date) => new Date(d.getTime() + RIYADH_OFFSET_MS).toISOString().slice(0, 10);
