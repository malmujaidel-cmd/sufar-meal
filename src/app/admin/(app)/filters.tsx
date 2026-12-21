import { SITES } from "@/server/catalog";
import type { RatingFilter } from "@/server/ratings";
import { sp1 } from "../flash";

type SP = Record<string, string | string[] | undefined>;

export function filterFrom(sp: SP): RatingFilter {
  const day = Number(sp1(sp, "day"));
  const site = sp1(sp, "site");
  const sup = sp1(sp, "supplier");
  return {
    day: Number.isInteger(day) && day >= 1 && day <= 30 ? day : null,
    site: SITES.some((s) => s.key === site) ? site : null,
    supplier: sup === "general" ? "general" : /^[1-8]$/.test(sup) ? Number(sup) : null,
    test: sp1(sp, "test") === "1",
  };
}

export const filterQuery = (f: RatingFilter) =>
  new URLSearchParams({
    ...(f.day ? { day: String(f.day) } : {}),
    ...(f.site ? { site: f.site } : {}),
    ...(f.supplier !== null && f.supplier !== undefined ? { supplier: String(f.supplier) } : {}),
    ...(f.test ? { test: "1" } : {}),
  }).toString();

export function Filters({ f, action, names }: { f: RatingFilter; action: string; names: Map<number, string> }) {
  return (
    <form method="get" action={action} className="card row">
      <label>
        اليوم{" "}
        <select name="day" defaultValue={f.day ?? ""}>
          <option value="">كل الأيام</option>
          {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </label>
      <label>
        المدينة{" "}
        <select name="site" defaultValue={f.site ?? ""}>
          <option value="">الكل</option>
          {SITES.map((s) => (
            <option key={s.key} value={s.key}>
              {s.ar}
            </option>
          ))}
        </select>
      </label>
      <label>
        الرمز{" "}
        <select name="supplier" defaultValue={f.supplier === null || f.supplier === undefined ? "" : String(f.supplier)}>
          <option value="">الكل</option>
          <option value="general">الرمز العام</option>
          {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {n} — {names.get(n) || `المورد ${n}`}
            </option>
          ))}
        </select>
      </label>
      <label>
        <input type="checkbox" name="test" value="1" defaultChecked={f.test} /> تقييمات التجربة
      </label>
      <button type="submit">عرض</button>
    </form>
  );
}
