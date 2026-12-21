import { desc, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { admins, auditLog } from "@/server/db/schema";
import { AUDIT_LABELS } from "@/server/audit";
import { sp1 } from "../../flash";

const riyadh = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 19).replace("T", " ");

export default async function Audit({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const page = Math.max(1, Number(sp1(sp, "page")) || 1);
  const [{ n }] = (await db.select({ n: sql<number>`count(*)::int` }).from(auditLog)) as [{ n: number }];
  const rows = await db.select().from(auditLog).orderBy(desc(auditLog.id)).limit(50).offset((page - 1) * 50);
  const names = new Map((await db.select({ id: admins.id, name: admins.name }).from(admins)).map((a) => [a.id, a.name]));
  const pages = Math.max(1, Math.ceil(n / 50));
  return (
    <>
      <h1>سجل الإجراءات</h1>
      <div className="card">
        <p className="muted">سجل إلحاقي: لا يُعدَّل ولا يُحذف. التوقيت بتوقيت الرياض.</p>
        <table>
          <thead>
            <tr>
              <th>الوقت</th>
              <th>المشرف</th>
              <th>الإجراء</th>
              <th>التفاصيل</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="num">{riyadh(r.at)}</td>
                <td>{r.adminId ? names.get(r.adminId) ?? "—" : "—"}</td>
                <td>{AUDIT_LABELS[r.action] ?? r.action}</td>
                <td>
                  <code style={{ fontSize: 12, whiteSpace: "pre-wrap", wordBreak: "break-word" }} dir="ltr">
                    {JSON.stringify(r.details).slice(0, 400)}
                  </code>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="pager">
          {page > 1 ? <a href={`/admin/audit?page=${page - 1}`}>السابق</a> : null}
          <span className="muted">
            صفحة {page} من {pages}
          </span>
          {page < pages ? <a href={`/admin/audit?page=${page + 1}`}>التالي</a> : null}
        </div>
      </div>
    </>
  );
}
