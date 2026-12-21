import { readdir } from "node:fs/promises";
import path from "node:path";
import { getDb } from "@/server/db";
import { listContents } from "@/server/content";
import { MEALS } from "@/server/catalog";
import { Flash } from "../../flash";
import { uploadWord } from "../../actions";

export default async function Meals({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rows = await listContents(getDb());
  const templates = (await readdir(path.join(process.cwd(), "templates")).catch(() => [] as string[])).filter((f) => f.endsWith(".docx")).sort();
  const cell = (meal: string, sup: number | null) => {
    const here = rows.filter((r) => r.mealKey === meal && r.supplierNumber === sup);
    const pub = here.find((r) => r.status === "published");
    const drafts = here.filter((r) => r.status === "draft");
    return (
      <td key={String(sup)}>
        {pub ? (
          <a className="pill pub" href={`/admin/meals/${pub.id}`}>
            {pub.source === "lab" ? "مختبر" : "منشور"}
          </a>
        ) : (
          <span className="pill none">—</span>
        )}{" "}
        {drafts.map((d) => (
          <a key={d.id} className="pill draft" href={`/admin/meals/${d.id}`}>
            مسودة
          </a>
        ))}
      </td>
    );
  };
  const orphans = rows.filter((r) => r.status === "draft" && !MEALS.some((m) => m.key === r.mealKey));
  return (
    <>
      <h1>بيانات الوجبات</h1>
      <Flash sp={sp} />
      <div className="card">
        <h2>رفع ملف Word</h2>
        <p className="muted">
          استخدم قالب بيانات الوجبة. يقرأ النظام الجداول بالقواعد، وما لا يتبع القالب يقرؤه الذكاء الاصطناعي ويُعلَّم للمراجعة. لا يُنشر شيء قبل مراجعتك.
        </p>
        <form action={uploadWord} className="row">
          <input type="file" name="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" required />
          <button type="submit">رفع وقراءة</button>
        </form>
        {templates.length ? (
          <p className="muted">
            القوالب:{" "}
            {templates.map((t, i) => (
              <span key={t}>
                {i ? " · " : ""}
                <a href={`/admin/templates/${encodeURIComponent(t)}`}>{t.replace(/\.docx$/, "")}</a>
              </span>
            ))}
          </p>
        ) : null}
      </div>
      <div className="card" style={{ overflowX: "auto" }}>
        <h2>حالة المحتوى</h2>
        <p className="muted">«العام» هو مواصفة الوجبة، ويظهر لكل مورد ليس له محتوى منشور (نتائج عيناته).</p>
        <table>
          <thead>
            <tr>
              <th>الوجبة</th>
              <th>العام</th>
              {Array.from({ length: 8 }, (_, i) => (
                <th key={i}>{i + 1}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {MEALS.map((m) => (
              <tr key={m.key}>
                <td>
                  {m.ar}
                  <div className="muted" dir="ltr" style={{ textAlign: "right" }}>
                    {m.key}
                  </div>
                </td>
                {cell(m.key, null)}
                {Array.from({ length: 8 }, (_, i) => cell(m.key, i + 1))}
              </tr>
            ))}
          </tbody>
        </table>
        {orphans.length ? (
          <p>
            مسودات دون رمز وجبة:{" "}
            {orphans.map((d) => (
              <a key={d.id} className="pill draft" href={`/admin/meals/${d.id}`}>
                مسودة
              </a>
            ))}
          </p>
        ) : null}
      </div>
    </>
  );
}
