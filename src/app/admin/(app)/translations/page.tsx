import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { translations } from "@/server/db/schema";
import { getSettings } from "@/server/settings";
import { coverage, hashOf, langName, sources } from "@/server/i18n";
import { LANGUAGES, UI } from "@/server/catalog";
import { Flash, sp1 } from "../../flash";
import { generateTranslations, saveTranslationAction } from "../../actions";

const KINDS: Record<string, string> = { health: "صحة", allergen: "حساسية", ui: "واجهة", content: "محتوى الوجبة" };

export default async function Translations({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const db = getDb();
  const s = await getSettings(db);
  const lang = sp1(sp, "lang");
  const kind = sp1(sp, "kind");
  const extra = (await db.selectDistinct({ lang: translations.lang }).from(translations)).map((r) => r.lang).filter((l) => !s.languages.includes(l));
  const langs = [...s.languages.filter((l) => l !== "ar"), ...extra];
  const cov = await Promise.all(langs.map(async (l) => ({ lang: l, ...(await coverage(db, l)) })));

  let detail: React.ReactNode = null;
  if (lang && lang !== "ar") {
    const all = await sources(db);
    const rows = await db.select().from(translations).where(eq(translations.lang, lang));
    const by = new Map(rows.map((r) => [r.sourceHash, r]));
    const order = ["health", "allergen", "content", "ui"];
    const list = all
      .filter((x) => !kind || x.kind === kind)
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
    detail = (
      <div className="card" id="t">
        <h2>
          {langName(lang)} <span className="muted">({lang})</span>
        </h2>
        <p className="row">
          <a href={`/admin/translations?lang=${lang}`}>الكل</a>
          {Object.entries(KINDS).map(([k, v]) => (
            <a key={k} href={`/admin/translations?lang=${lang}&kind=${k}`}>
              {v}
            </a>
          ))}
        </p>
        <p className="muted">نصوص الصحة والحساسية تُراجع أولًا من مختص يتقن اللغة. علّم «مراجعة» بعد التحقق.</p>
        <table>
          <thead>
            <tr>
              <th>النوع</th>
              <th>النص العربي</th>
              <th>الترجمة</th>
            </tr>
          </thead>
          <tbody>
            {list.map((x) => {
              const r = by.get(hashOf(x.text));
              const builtIn = lang === "en" ? UI[x.text] : undefined;
              return (
                <tr key={x.text}>
                  <td>
                    <span className={`pill ${x.kind === "health" || x.kind === "allergen" ? "draft" : "none"}`}>{KINDS[x.kind]}</span>
                  </td>
                  <td style={{ maxWidth: 320 }}>{x.text}</td>
                  <td>
                    <form action={saveTranslationAction} className="row" style={{ gap: 6 }}>
                      <input type="hidden" name="lang" value={lang} />
                      <input type="hidden" name="source" value={x.text} />
                      <input type="hidden" name="kind" value={kind} />
                      <input name="text" defaultValue={r?.text ?? builtIn ?? ""} style={{ width: 300 }} dir="auto" lang={lang} />
                      <label className="muted">
                        <input type="checkbox" name="reviewed" defaultChecked={r?.status === "reviewed" || (!r && !!builtIn)} /> مراجعة
                      </label>
                      <button type="submit" className="ghost" style={{ padding: "2px 10px" }}>
                        حفظ
                      </button>
                      {!r && !builtIn ? <span className="pill none">ناقصة</span> : r?.status === "machine" ? <span className="pill draft">آلية</span> : <span className="pill pub">مراجعة</span>}
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <>
      <h1>الترجمات</h1>
      <Flash sp={sp} />
      <div className="card">
        <p className="muted">
          النص العربي هو الأصل. تُترجم النصوص آليًا عند نشر بيانات وجبة وعند أول طلب للغة جديدة، وتظهر للصائم بعلامة «ترجمة آلية» حتى تُراجع.
        </p>
        <table>
          <thead>
            <tr>
              <th>اللغة</th>
              <th className="num">مترجمة</th>
              <th className="num">مراجعة</th>
              <th className="num">صحة وحساسية تنتظر المراجعة</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {cov.map((c) => (
              <tr key={c.lang}>
                <td>
                  <a href={`/admin/translations?lang=${c.lang}`}>{langName(c.lang)}</a> <span className="muted">{c.lang}</span>
                  {!s.languages.includes(c.lang) ? <span className="pill none"> طُلبت تلقائيًا</span> : null}
                </td>
                <td className="num">
                  {c.translated} / {c.total}
                </td>
                <td className="num">{c.reviewed}</td>
                <td className="num">{c.healthPending ? <span className="pill draft">{c.healthPending}</span> : "0"}</td>
                <td>
                  {c.translated < c.total ? (
                    <form action={generateTranslations}>
                      <input type="hidden" name="lang" value={c.lang} />
                      <button type="submit" className="ghost" style={{ padding: "2px 10px" }}>
                        ترجمة الناقص آليًا
                      </button>
                    </form>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">اللغات المعروضة في قائمة الصفحة تُحدَّد في الإعدادات ({LANGUAGES.length} لغة متاحة).</p>
      </div>
      {detail}
    </>
  );
}

