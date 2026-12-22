import { getDb } from "@/server/db";
import { suppliers } from "@/server/db/schema";
import { dashboard } from "@/server/ratings";
import { getSettings } from "@/server/settings";
import { ramadanDay } from "@/server/day";
import { Filters, filterFrom, filterQuery } from "./filters";

const fmt = (x: number | null) => (x === null || Number.isNaN(x) ? "—" : x.toFixed(2));

export default async function Dashboard({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const f = filterFrom(sp);
  const d = await dashboard(db, f);
  const names = new Map((await db.select().from(suppliers)).map((r) => [r.number, r.name]));
  const s = await getSettings(db);
  const today = ramadanDay(new Date(), s.ramadanStart, s.days, s.boundaryHour, s.rotation);
  const maxStars = Math.max(1, ...d.stars.map((x) => x.n));
  const maxTag = Math.max(1, ...d.tags.map((x) => x.n));
  return (
    <>
      <h1>لوحة التقييمات</h1>
      <p className="muted">
        {today.day ? `اليوم ${today.day} من رمضان — وجبة اليوم: النموذج ${today.model}.` : s.ramadanStart ? "خارج أيام رمضان." : "لم يُحدَّد تاريخ أول رمضان في الإعدادات."}
        {s.trialMode ? " وضع التجربة مفعّل: تُقبل التقييمات وتُعلَّم تجريبية." : ""}
      </p>
      {d.alerts.map((a) => (
        <div key={a.site} className="msg err" role="alert">
          تنبيه تلف: {a.n} ملاحظة «{d.alertLabels.join("» أو «")}» في {a.siteName} خلال الساعة الأخيرة (الحد {d.damageAlert}).
        </div>
      ))}
      <Filters f={f} action="/admin" names={names} />
      <div className="grid">
        <div className="card">
          <h2>عدد التقييمات</h2>
          <div className="kpi">{d.total.n.toLocaleString("en")}</div>
        </div>
        <div className="card">
          <h2>متوسط التقييم</h2>
          <div className="kpi">
            {fmt(d.total.avg)} <small>من 5</small>
          </div>
        </div>
        <div className="card">
          <h2>توزيع النجوم</h2>
          <table>
            <tbody>
              {d.stars
                .slice()
                .reverse()
                .map((x) => (
                  <tr key={x.stars}>
                    <td style={{ width: 40 }}>{x.stars}★</td>
                    <td>
                      <div className="bar">
                        <i style={{ width: `${(x.n / maxStars) * 100}%` }} />
                      </div>
                    </td>
                    <td className="num">{x.n}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
      <div className="grid">
        <div className="card">
          <h2>حسب الوجبة والمدينة</h2>
          <table>
            <thead>
              <tr>
                <th>الوجبة</th>
                <th>المدينة</th>
                <th className="num">العدد</th>
                <th className="num">المتوسط</th>
              </tr>
            </thead>
            <tbody>
              {d.byMeal.map((r) => (
                <tr key={r.mealKey + r.site}>
                  <td>{r.meal}</td>
                  <td>{r.siteName}</td>
                  <td className="num">{r.n}</td>
                  <td className="num">{fmt(r.avg)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="card">
          <h2>الملاحظات السريعة</h2>
          <table>
            <tbody>
              {d.tags.map((x) => (
                <tr key={x.key}>
                  <td>
                    {x.label}
                    {x.active ? null : <span className="muted"> (موقوفة)</span>}
                  </td>
                  <td>
                    <div className="bar">
                      <i style={{ width: `${(x.n / maxTag) * 100}%` }} />
                    </div>
                  </td>
                  <td className="num">{x.n}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
        <div className="card">
          <h2>حسب الرمز (المورد) والمدينة</h2>
          <table>
            <thead>
              <tr>
                <th>الرمز</th>
                <th className="num">مكة المكرمة</th>
                <th className="num">المدينة المنورة</th>
                <th className="num">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {d.bySupplier.length ? (
                d.bySupplier.map((r) => (
                  <tr key={String(r.supplier)}>
                    <td style={{ whiteSpace: "nowrap" }}>{r.supplier === null ? r.name : `${r.supplier} — ${r.name}`}</td>
                    {r.sites.map((x) => (
                      <td key={x.site} className="num">
                        {x.n ? `${fmt(x.avg)} (${x.n})` : "—"}
                      </td>
                    ))}
                    <td className="num">
                      {fmt(r.avg)} ({r.n})
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="muted">
                    لا تقييمات.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="muted">المتوسط (العدد). المدينة كما اختارها الصائم.</p>
          <p className="muted">تقييمات الرمز العام لا تُنسب لمورد.</p>
        </div>
      <div className="card">
        <h2>حسب اليوم</h2>
        <table>
          <thead>
            <tr>
              <th>اليوم</th>
              <th className="num">العدد</th>
              <th className="num">المتوسط</th>
            </tr>
          </thead>
          <tbody>
            {d.byDay.map((r) => (
              <tr key={r.day}>
                <td>{r.day || "تجريبي"}</td>
                <td className="num">{r.n}</td>
                <td className="num">{fmt(r.avg)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p>
        <a className="btn ghost" href={`/admin/ratings/export?${filterQuery(f)}`}>
          تصدير التقييمات (Excel)
        </a>{" "}
        <a className="btn ghost" href={`/admin/comments?${filterQuery(f)}`}>
          التعليقات
        </a>
      </p>
      <p className="muted">التقييمات آراء للاسترشاد، ولا أثر تعاقدي لها.</p>
    </>
  );
}
