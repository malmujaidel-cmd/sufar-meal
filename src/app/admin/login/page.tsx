import { Flash } from "../flash";
import { login } from "../actions";

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  return (
    <main className="login">
      <div className="card">
        <h1>إدارة صفحة الوجبة</h1>
        <p className="muted">m.sufar.org — للمشرف فقط</p>
        <Flash sp={sp} />
        <form action={login}>
          <label className="f">
            <span>البريد الإلكتروني</span>
            <input type="email" name="email" required autoComplete="username" style={{ width: "100%" }} dir="ltr" />
          </label>
          <label className="f">
            <span>كلمة المرور</span>
            <input type="password" name="password" required autoComplete="current-password" style={{ width: "100%" }} dir="ltr" />
          </label>
          <button type="submit">دخول</button>
        </form>
      </div>
    </main>
  );
}
