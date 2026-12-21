/**
 * In-memory sliding-window limits (one process). Enough for one app container; the database
 * unique keys still stop duplicate ratings if the limit is bypassed.
 */
const g = globalThis as unknown as { __mealRate?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__mealRate ??= new Map<string, number[]>());

/** Records a hit and returns false when `key` already had `max` hits in the last `windowMs`. */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (list.length >= max) {
    hits.set(key, list);
    return false;
  }
  list.push(now);
  hits.set(key, list);
  if (hits.size > 50_000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}

/** Counts a failure only (for logins): true while under the limit. */
export function underLimit(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  return (hits.get(key) ?? []).filter((t) => now - t < windowMs).length < max;
}
export function recordFailure(key: string, now = Date.now()) {
  const list = hits.get(key) ?? [];
  list.push(now);
  hits.set(key, list);
}
export function clearFailures(key: string) {
  hits.delete(key);
}
/** For tests. */
export function resetLimits() {
  hits.clear();
}
