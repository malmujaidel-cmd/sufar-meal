import QRCode from "qrcode";
import { redirect } from "next/navigation";
import { currentSession, pendingSecret } from "@/server/auth/session";
import { otpauthUri } from "@/server/auth/totp";
import { Flash } from "../../flash";
import { startEnrol, verifyCode } from "../../actions";

export default async function Totp({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const s = await currentSession();
  if (!s) redirect("/admin/login");
  if (s.session.mfa) redirect("/admin");
  const enrolled = !!s.admin.totpSecret;
  const pending = enrolled ? null : await pendingSecret(s.admin.id);
  const qr = pending ? await QRCode.toDataURL(otpauthUri(pending, s.admin.email), { margin: 1, width: 220 }) : null;
  const codeForm = (
    <form action={verifyCode}>
      <label className="f">
        <span>الرمز من تطبيق المصادقة (6 أرقام)</span>
        <input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" required dir="ltr" style={{ width: 160, letterSpacing: 4 }} />
      </label>
      <button type="submit">تحقق</button>
    </form>
  );
  return (
    <main className="login">
      <div className="card">
        <h1>التحقق بخطوتين</h1>
        <Flash sp={sp} />
        {enrolled ? (
          codeForm
        ) : pending ? (
          <>
            <p>امسح الرمز بتطبيق المصادقة (Google Authenticator أو Microsoft Authenticator)، ثم أدخل الرمز الظاهر فيه.</p>
            <img src={qr!} alt="رمز إعداد تطبيق المصادقة" width={220} height={220} />
            <p className="muted">
              أو أدخل المفتاح يدويًا: <code dir="ltr">{pending}</code>
            </p>
            {codeForm}
          </>
        ) : (
          <>
            <p>الدخول إلى الإدارة يتطلب تطبيق مصادقة على جوالك. أعدّه مرة واحدة.</p>
            <form action={startEnrol}>
              <button type="submit">إعداد تطبيق المصادقة</button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
