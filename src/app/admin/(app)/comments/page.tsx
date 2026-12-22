import { getDb } from "@/server/db";
import { suppliers } from "@/server/db/schema";
import { CATEGORY_LABELS, comments, tagLabels } from "@/server/ratings";
import { mealOf, SITES } from "@/server/catalog";
import { getSettings } from "@/server/settings";
import { Flash, sp1 } from "../../flash";
import { Filters, filterFrom, filterQuery } from "../filters";
import { processCommentsAction } from "../../actions";

const riyadh = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 16).replace("T", " ");

export default async function Comments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const f = filterFrom(sp);
  const page = Math.max(1, Number(sp1(sp, "page")) || 1);
  const c = await comments(db, f, page);
  const names = new Map((await db.select().from(suppliers)).map((r) => [r.number, r.name]));
  const pages = Math.max(1, Math.ceil(c.total / 50));
  const tagList = (await getSettings(db)).tags;
  const q = filterQuery(f);
  return (
    <>
      <h1>التعليقات</h1>
      <Flash sp={sp} />
      <Filters f={f} action="/admin/comments" names={names} />
      {c.pending ? (
        <form action={processCommentsAction} className="msg warn">
          {c.pending} تعليقًا لم يُترجم أو يُصنَّف بعد.{" "}
          <button type="submit" className="ghost">
            ترجمة وتصنيف الآن
          </button>
        </form>
      ) : null}
      <div className="card">
        <p className="muted">الترجمة العربية والتصنيف مقترحان آليًا. النص الأصلي هو المرجع. ({c.total} تعليقًا)</p>
        <table>
          <thead>
            <tr>
              <th>الوقت</th>
              <th>الوجبة / المدينة / الرمز</th>
              <th className="num">النجوم</th>
              <th>التعليق</th>
              <th>التصنيف</th>
            </tr>
          </thead>
          <tbody>
            {c.rows.map((r) => (
              <tr key={r.id}>
                <td className="num">
                  {riyadh(r.updatedAt)}
                  <div className="muted">{r.day ? `اليوم ${r.day}` : "تجريبي"}</div>
                </td>
                <td>
                  {mealOf(r.mealKey)?.ar}
                  <div className="muted">
                    {SITES.find((s) => s.key === r.site)?.ar} — {r.supplierNumber === null ? "الرمز العام" : `${r.supplierNumber} ${names.get(r.supplierNumber) ?? ""}`}
                  </div>
                  {r.tags.length ? <div className="muted">{tagLabels(r.tags, tagList)}</div> : null}
                </td>
                <td className="num">{r.stars}★</td>
                <td>
                  <div dir="auto">{r.comment}</div>
                  {r.commentAr && r.commentAr !== r.comment ? (
                    <div className="muted">
                      [{r.lang}] {r.commentAr}
                    </div>
                  ) : null}
                </td>
                <td>{r.category ? CATEGORY_LABELS[r.category as keyof typeof CATEGORY_LABELS] ?? r.category : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pager">
          {page > 1 ? <a href={`/admin/comments?${q}&page=${page - 1}`}>السابق</a> : null}
          <span className="muted">
            صفحة {page} من {pages}
          </span>
          {page < pages ? <a href={`/admin/comments?${q}&page=${page + 1}`}>التالي</a> : null}
        </div>
      </div>
    </>
  );
}
