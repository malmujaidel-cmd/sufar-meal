import { requireAdmin } from "@/server/auth/session";
import { logout } from "../actions";

const LINKS = [
  ["/admin", "لوحة التقييمات"],
  ["/admin/comments", "التعليقات"],
  ["/admin/meals", "بيانات الوجبات"],
  ["/admin/photos", "صور الوجبات"],
  ["/admin/suppliers", "الموردون والرموز"],
  ["/admin/translations", "الترجمات"],
  ["/admin/settings", "الإعدادات"],
  ["/admin/audit", "سجل الإجراءات"],
] as const;

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  return (
    <div className="shell">
      <nav className="side" aria-label="القائمة">
        <div className="brand">
          صفحة الوجبة
          <small>m.sufar.org — {admin.name}</small>
        </div>
        {LINKS.map(([href, label]) => (
          <a key={href} href={href}>
            {label}
          </a>
        ))}
        <form action={logout}>
          <button type="submit">خروج</button>
        </form>
      </nav>
      <main className="content">{children}</main>
    </div>
  );
}
