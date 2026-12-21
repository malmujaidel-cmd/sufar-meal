import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { dataOf, getContent } from "@/server/content";
import { publishProblems } from "@/server/word";
import { ALLERGENS, MEALS, NOTE_FIELDS, NUTRIENTS } from "@/server/catalog";
import { Flash } from "../../../flash";
import { contentAction, saveDraft } from "../../../actions";

const yn = (v: boolean | null | undefined) => (v === true ? "نعم" : v === false ? "لا" : "");
const STATUS: Record<string, string> = { draft: "مسودة", published: "منشور", archived: "مؤرشف" };
const BY: Record<string, string> = { template: "القالب (بالقواعد)", ai: "الذكاء الاصطناعي — راجع كل قيمة", manual: "إدخال يدوي" };

export default async function MealEdit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const c = await getContent(getDb(), id);
  if (!c) notFound();
  const d = dataOf(c);
  const draft = c.status === "draft";
  const problems = draft ? publishProblems(d) : [];
  const ro = !draft;
  return (
    <>
      <p>
        <a href="/admin/meals">← بيانات الوجبات</a>
      </p>
      <h1>
        {d.name || "وجبة دون اسم"} <span className={`pill ${draft ? "draft" : c.status === "published" ? "pub" : "none"}`}>{STATUS[c.status]}</span>
      </h1>
      <Flash sp={sp} />
      <p className="muted">
        مصدر القراءة: {BY[c.extractedBy] ?? c.extractedBy}
        {c.fileId ? (
          <>
            {" "}
            — <a href={`/admin/files/${c.fileId}`}>الملف الأصلي</a>
          </>
        ) : null}
      </p>
      {draft && c.warnings.length ? (
        <div className="msg warn">
          <strong>نقاط للمراجعة من القراءة:</strong>
          <ul>
            {c.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {problems.length ? (
        <div className="msg err">
          <strong>قبل النشر:</strong>
          <ul>
            {problems.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <form action={saveDraft}>
        <input type="hidden" name="id" value={c.id} />
        <fieldset disabled={ro} style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="card">
            <h2>الوجبة</h2>
            <div className="row">
              <label className="f">
                <span>رمز الوجبة</span>
                <select name="mealKey" defaultValue={d.mealKey ?? ""} required>
                  <option value="">—</option>
                  {MEALS.map((m) => (
                    <option key={m.key} value={m.key}>
                      {m.key} — {m.ar}
                    </option>
                  ))}
                </select>
              </label>
              <label className="f">
                <span>اسم الوجبة</span>
                <input name="name" defaultValue={d.name} style={{ width: 260 }} />
              </label>
              <label className="f">
                <span>رقم المورد</span>
                <select name="supplierNumber" defaultValue={d.supplierNumber ?? ""}>
                  <option value="">المواصفة العامة</option>
                  {Array.from({ length: 8 }, (_, i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}
                    </option>
                  ))}
                </select>
              </label>
              <label className="f">
                <span>مصدر القيم الغذائية</span>
                <select name="source" defaultValue={d.source}>
                  <option value="spec">مواصفة (تقديرية)</option>
                  <option value="lab">تحليل مختبر</option>
                </select>
              </label>
              <label className="f">
                <span>مرجع التحليل</span>
                <input name="labRef" defaultValue={d.labRef} />
              </label>
            </div>
          </div>
          <div className="card">
            <h2>المكونات</h2>
            <p className="muted">سطر لكل صنف: الصنف | الحصة | ملاحظة</p>
            <textarea name="components" rows={Math.max(6, d.components.length + 2)} defaultValue={d.components.map((x) => [x.name, x.portion, x.note].filter((v, i) => v || i < 2).join(" | ")).join("\n")} />
          </div>
          <div className="grid">
            <div className="card">
              <h2>القيم الغذائية (للوجبة كاملة)</h2>
              <table>
                <tbody>
                  {NUTRIENTS.map((n) => (
                    <tr key={n.key}>
                      <td>{n.label}</td>
                      <td>
                        <input name={`nut_${n.key}`} defaultValue={d.nutrition[n.key]?.text ?? ""} style={{ width: 110 }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card">
              <h2>مسبّبات الحساسية</h2>
              <table>
                <thead>
                  <tr>
                    <th>المسبّب</th>
                    <th>يحتوي</th>
                    <th>قد يحتوي آثارًا</th>
                  </tr>
                </thead>
                <tbody>
                  {ALLERGENS.map((a) => (
                    <tr key={a.key}>
                      <td>{a.ar}</td>
                      {(["al", "tr"] as const).map((p) => (
                        <td key={p}>
                          <select name={`${p}_${a.key}`} defaultValue={yn(p === "al" ? d.allergens[a.key]?.contains : d.allergens[a.key]?.traces)}>
                            <option value="">—</option>
                            <option value="نعم">نعم</option>
                            <option value="لا">لا</option>
                          </select>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="card">
            <h2>تنبيهات</h2>
            {NOTE_FIELDS.map((f) => (
              <label key={f.key} className="f">
                <span>{f.label}</span>
                <input name={`note_${f.key}`} defaultValue={d.notes[f.key] ?? ""} style={{ width: "100%" }} />
              </label>
            ))}
          </div>
          {draft ? (
            <p className="row">
              <button type="submit" name="then" value="save" className="ghost">
                حفظ المسودة
              </button>
              <button type="submit" name="then" value="publish">
                حفظ ونشر
              </button>
              <span className="muted">النشر يستبدل المحتوى المنشور للوجبة والمورد نفسيهما.</span>
            </p>
          ) : null}
        </fieldset>
      </form>
      <div className="row">
        {draft ? (
          <form action={contentAction}>
            <input type="hidden" name="id" value={c.id} />
            <button type="submit" name="op" value="delete" className="danger">
              حذف المسودة
            </button>
          </form>
        ) : (
          <>
            <form action={contentAction}>
              <input type="hidden" name="id" value={c.id} />
              <button type="submit" name="op" value="copy" className="ghost">
                نسخ إلى مسودة للتعديل
              </button>
            </form>
            {c.status === "published" ? (
              <form action={contentAction}>
                <input type="hidden" name="id" value={c.id} />
                <button type="submit" name="op" value="unpublish" className="danger">
                  إيقاف النشر
                </button>
              </form>
            ) : null}
          </>
        )}
      </div>
    </>
  );
}
