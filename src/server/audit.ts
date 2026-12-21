import type { DbOrTx } from "./db";
import { auditLog } from "./db/schema";

/** Append one entry to the audit log (the table refuses updates and deletes). */
export async function audit(db: DbOrTx, adminId: string | null, action: string, details: Record<string, unknown> = {}) {
  await db.insert(auditLog).values({ adminId, action, details });
}

/** Arabic labels of audit actions (every action has one). */
export const AUDIT_LABELS: Record<string, string> = {
  "admin.login": "دخول",
  "admin.login_failed": "محاولة دخول فاشلة",
  "admin.totp_enrolled": "تفعيل تطبيق المصادقة",
  "admin.logout": "خروج",
  "admin.created": "إنشاء حساب مشرف",
  "admin.password_changed": "تغيير كلمة المرور",
  "content.uploaded": "رفع ملف بيانات وجبة",
  "content.edited": "تعديل مسودة وجبة",
  "content.published": "نشر بيانات وجبة",
  "content.unpublished": "إيقاف نشر بيانات وجبة",
  "content.draft_deleted": "حذف مسودة",
  "photo.added": "إضافة صورة وجبة",
  "photo.removed": "حذف صورة وجبة",
  "supplier.saved": "حفظ بيانات مورد",
  "settings.saved": "حفظ الإعدادات",
  "translation.generated": "توليد ترجمات آلية",
  "translation.saved": "حفظ ترجمة",
  "ratings.exported": "تصدير التقييمات",
  "ratings.comments_processed": "ترجمة التعليقات وتصنيفها",
};
