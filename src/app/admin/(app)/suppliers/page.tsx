import { getDb } from "@/server/db";
import { suppliers } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { Flash } from "../../flash";
import { saveSuppliers } from "../../actions";
import { codeUrl } from "../../qr/[n]/url";

export default async function Suppliers({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const rows = new Map((await db.select().from(suppliers)).map((r) => [r.number, r]));
  const s = await getSettings(db);
  return (
    <>
      <h1>الموردون والرموز</h1>
      <Flash sp={sp} />
      <div className="card">
        <h2>الرمز العام</h2>
        <div className="row">
          <img className="qr" src="/admin/qr/0" alt="الرمز العام" />
          <div>
            <p dir="ltr" style={{ textAlign: "right" }}>
              <code>{codeUrl(s.baseUrl, 0)}</code>
            </p>
            <p className="muted">لا علاقة له بأي مورد، ولا يسأل عنه. يفتح على وجبة اليوم.</p>
            <a href="/admin/qr/0?download=svg">تنزيل SVG</a> · <a href="/admin/qr/0?download=png">تنزيل PNG</a>
          </div>
        </div>
      </div>
      <form action={saveSuppliers} className="card">
        <h2>رموز الموردين</h2>
        <p className="muted">أسماء الموردين داخلية للوحة التقييمات فقط ولا تظهر للصائم.</p>
        <table>
          <thead>
            <tr>
              <th>الرقم</th>
              <th>اسم المورد (داخلي)</th>
              <th>مفعّل</th>
              <th>الرمز</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 8 }, (_, i) => i + 1).map((n) => (
              <tr key={n}>
                <td>{n}</td>
                <td>
                  <input name={`name_${n}`} defaultValue={rows.get(n)?.name ?? ""} style={{ width: 280 }} />
                </td>
                <td>
                  <input type="checkbox" name={`active_${n}`} defaultChecked={rows.get(n)?.active ?? false} />
                </td>
                <td>
                  <img src={`/admin/qr/${n}`} alt={`رمز المورد ${n}`} width={72} height={72} />
                  <div className="muted" dir="ltr" style={{ textAlign: "right" }}>
                    {codeUrl(s.baseUrl, n)}
                  </div>
                  <a href={`/admin/qr/${n}?download=svg`}>SVG</a> · <a href={`/admin/qr/${n}?download=png`}>PNG</a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          <button type="submit">حفظ</button>
        </p>
      </form>
    </>
  );
}
