/**
 * The public meal page, for the general code (supplier = null) and the supplier codes (1–8).
 * Every text goes through t() in this one function so the "machine translation" label is known
 * before the page is returned.
 */
import { publicContext } from "@/server/public";
import { Fragment } from "react";
import { LANGUAGES, MEALS, NOTE_FIELDS, NUTRIENTS, SITES, mealOf, type MealDef } from "@/server/catalog";
import { mealView, type MealView } from "@/server/content";
import { myRating, ratingWindow } from "@/server/ratings";
import { rate } from "./actions";

type Search = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export async function MealPage({ supplier, searchParams }: { supplier: number | null; searchParams: Search }) {
  const ctx = await publicContext();
  const { db, tr, settings, lang } = ctx;
  const t = tr.t;
  const base = supplier === null ? "/" : `/${supplier}`;
  const href = (q: Record<string, string>) => {
    const s = new URLSearchParams(q).toString();
    return s ? `${base}?${s}` : base;
  };
  const model = ctx.today.model;
  const selected = mealOf(one(searchParams.meal));
  const showAll = one(searchParams.all) === "1" || model === null;

  const offered = LANGUAGES.filter((l) => settings.languages.includes(l.code));
  const langMenu = (
    <details className="lang">
      <summary aria-label={t("اللغة")}>{LANGUAGES.find((l) => l.code === lang)?.name ?? lang}</summary>
      <ul>
        {offered.map((l) => (
          <li key={l.code}>
            <a href={href({ ...(selected ? { meal: selected.key } : {}), lang: l.code })} lang={l.code} dir={l.rtl ? "rtl" : "ltr"} aria-current={l.code === lang ? "true" : undefined}>
              {l.name}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );

  // The city: Nusk meals are in Makkah only; prayer-area meals ask once (saved on the phone).
  const mine = selected ? await myRating(db, ctx.deviceId, selected.key, ctx.now) : null;
  const inSites = (x: string | null | undefined) => (selected && x && selected.sites.includes(x as never) ? x : null);
  const site = !selected ? null : selected.sites.length === 1 ? selected.sites[0]! : inSites(ctx.savedSite) ?? inSites(mine?.site);
  const askCity = !!selected && selected.sites.length > 1 && (one(searchParams.city) === "change" || !site);

  let body: React.ReactNode;
  if (selected && askCity) {
    body = (
      <>
        <a className="back" href={href(showAll && model !== null ? { all: "1" } : {})}>
          {tr.rtl ? "→" : "←"} {t("رجوع")}
        </a>
        <h1>{t("أين استلمت وجبتك؟")}</h1>
        <div className="cards">
          {SITES.filter((x) => selected.sites.includes(x.key)).map((x) => (
            <a key={x.key} className="btn city" href={href({ meal: selected.key, site: x.key })} aria-current={x.key === site ? "true" : undefined}>
              {t(x.ar)}
            </a>
          ))}
        </div>
      </>
    );
  } else if (!selected) {
    const shown = showAll ? MEALS : MEALS.filter((m) => m.model === model);
    const views = new Map<string, MealView>();
    for (const m of shown) views.set(m.key, await mealView(db, m.key, supplier));
    const card = (m: MealDef) => {
      const v = views.get(m.key)!;
      return (
        <a key={m.key} className="meal-card" href={href({ meal: m.key })}>
          <div className="ph" style={v.photoId ? { backgroundImage: `url(/p/${v.photoId})` } : undefined} aria-hidden="true">
            {v.photoId ? "" : "🍽"}
          </div>
          <div className="nm">
            {t(m.ar)}
            {m.model === model ? <span className="tag">{t("وجبة اليوم")}</span> : null}
          </div>
        </a>
      );
    };
    body = showAll ? (
      <>
        <h1>{t("اختر وجبتك")}</h1>
        <h2 className="group-title">{t("وجبات المصليات")}</h2>
        <div className="cards two">{MEALS.filter((m) => m.category === "musalla").map(card)}</div>
        <h2 className="group-title">{t("وجبات النسك")}</h2>
        <div className="cards two">{MEALS.filter((m) => m.category === "nusk").map(card)}</div>
      </>
    ) : (
      <>
        <h1>{t("وجبة اليوم")}</h1>
        <div className="cards two">{shown.map(card)}</div>
        <a className="link-btn" href={href({ all: "1" })}>
          {t("وجبتي مختلفة")}
        </a>
      </>
    );
  } else {
    const v = await mealView(db, selected.key, supplier);
    const c = v.content;
    const window = await ratingWindow(db, ctx.now);
    const done = one(searchParams.done) === "1";
    const editing = one(searchParams.edit) === "1";
    const err = one(searchParams.err);
    const num = (x: number | null, text: string) => (x === null ? text : new Intl.NumberFormat(lang === "ar" ? "ar-SA-u-nu-latn" : lang).format(x));

    const allergyBox = !c ? null : !v.allergens.complete ? (
      <section className="panel allergy" aria-labelledby="al">
        <h2 id="al">{t("مسبّبات الحساسية")}</h2>
        <p>{t("لم تُحدَّد مسبّبات الحساسية لهذه الوجبة بعد")}</p>
      </section>
    ) : v.allergens.contains.length || v.allergens.traces.length ? (
      <section className="panel allergy" aria-labelledby="al">
        <h2 id="al">⚠ {t("مسبّبات الحساسية")}</h2>
        {v.allergens.contains.length ? (
          <>
            <strong>{t("يحتوي على")}</strong>
            <ul className="chips">
              {v.allergens.contains.map((a) => (
                <li key={a}>{t(a)}</li>
              ))}
            </ul>
          </>
        ) : null}
        {v.allergens.traces.length ? (
          <>
            <strong>{t("قد يحتوي على آثار من")}</strong>
            <ul className="chips">
              {v.allergens.traces.map((a) => (
                <li key={a}>{t(a)}</li>
              ))}
            </ul>
          </>
        ) : null}
      </section>
    ) : (
      <section className="panel allergy none">
        <strong>{t("لا يحتوي على مسبّبات الحساسية الشائعة")}</strong>
      </section>
    );

    let rating: React.ReactNode;
    if (!window.open) rating = <p className="muted">{t("التقييم متاح خلال شهر رمضان")}</p>;
    else if (done && !editing)
      rating = (
        <div className="thanks">
          <div className="big" aria-hidden="true">✓</div>
          <h2>{t("شكرًا لك، وصل تقييمك")}</h2>
          <p>{t("تقبّل الله صيامك")}</p>
          <p className="muted">{t("يمكنك تعديل تقييمك لهذه الوجبة اليوم")}</p>
          <a href={href({ meal: selected.key, edit: "1" })}>{t("تعديل تقييمي")}</a>
        </div>
      );
    else
      rating = (
        <form action={rate}>
          <h2>{t("قيّم وجبتك")}</h2>
          {err ? <p className="err" role="alert">{err === "limit" ? t("محاولات كثيرة من هذه الشبكة، حاول بعد قليل") : err === "closed" ? t("التقييم مغلق الآن") : t("تعذّر إرسال التقييم، تحقق من اختياراتك وحاول مرة أخرى")}</p> : null}
          <input type="hidden" name="n" value={supplier ?? ""} />
          <input type="hidden" name="meal" value={selected.key} />
          <input type="hidden" name="lang" value={lang} />
          <input type="hidden" name="site" value={site ?? ""} />
          <fieldset>
            <legend>{t("تقييمك العام")}</legend>
            <div className="stars" role="radiogroup" aria-label={t("اختر عدد النجوم")}>
              {[5, 4, 3, 2, 1].map((k) => (
                <Fragment key={k}>
                  <input type="radio" id={`s${k}`} name="stars" value={k} required defaultChecked={mine?.stars === k} />
                  <label htmlFor={`s${k}`} title={String(k)}>
                    ★<span className="sr" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{k}</span>
                  </label>
                </Fragment>
              ))}
            </div>
          </fieldset>
          {/* The quick notes appear only for a low rating (settings.issueStars), without JavaScript. */}
          <style dangerouslySetInnerHTML={{ __html: `@supports selector(:has(*)){.issues{display:none}${Array.from({ length: settings.issueStars }, (_, k) => `form:has(#s${k + 1}:checked) .issues`).join(",")}{display:block}}` }} />
          <fieldset className="issues">
            <legend>{t("ما الذي لم يعجبك؟ (اختياري)")}</legend>
            <div className="pills">
              {settings.tags.filter((g) => g.active).map((g) => (
                <label key={g.key}>
                  <input type="checkbox" name="tags" value={g.key} defaultChecked={mine?.tags.includes(g.key)} />
                  {t(g.ar)}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>
              <label htmlFor="comment">{t("تعليق (اختياري)")}</label>
            </legend>
            <textarea id="comment" name="comment" maxLength={500} defaultValue={mine?.comment ?? ""} dir="auto" />
          </fieldset>
          {mine ? <p className="muted">{t("يمكنك تعديل تقييمك لهذه الوجبة اليوم")}</p> : null}
          <button className="btn" type="submit">
            {t("إرسال التقييم")}
          </button>
        </form>
      );

    body = (
      <>
        <a className="back" href={href(showAll && model !== null ? { all: "1" } : {})}>
          {tr.rtl ? "→" : "←"} {t("رجوع")}
        </a>
        {v.photoId ? (
          <div className="hero">
            <img src={`/p/${v.photoId}`} alt={t(selected.ar)} />
          </div>
        ) : null}
        <h1>
          {t(selected.ar)}
          {selected.model === model ? <span className="tag" style={{ fontSize: 13, marginInlineStart: 8, background: "var(--gold)", color: "#fff", borderRadius: 999, padding: "0 10px", verticalAlign: "middle" }}>{t("وجبة اليوم")}</span> : null}
        </h1>
        {selected.sites.length > 1 && site ? (
          <p className="place">
            📍 {t(SITES.find((x) => x.key === site)!.ar)} ·{" "}
            <a href={href({ meal: selected.key, city: "change" })}>{t("تغيير المدينة")}</a>
          </p>
        ) : null}
        {!c ? (
          <section className="panel">
            <p>{t("معلومات الوجبة غير متاحة الآن")}</p>
          </section>
        ) : (
          <>
            {allergyBox}
            <section className="panel" aria-labelledby="cm">
              <h2 id="cm">{t("المكونات")}</h2>
              <ul className="comp">
                {c.components.map((x, i) => (
                  <li key={i}>
                    <span dir="auto">
                      {t(x.name)}
                      {x.note ? <span className="note">{t(x.note)}</span> : null}
                    </span>
                    {x.portion ? <span className="por" dir="auto">{t(x.portion)}</span> : null}
                  </li>
                ))}
              </ul>
            </section>
            <section className="panel" aria-labelledby="nt">
              <h2 id="nt">{t("القيم الغذائية للوجبة كاملة")}</h2>
              <table className="nut">
                <tbody>
                  {NUTRIENTS.filter((n) => c.nutrition[n.key]?.text).map((n) => (
                    <tr key={n.key} className={n.key === "kcal" ? "main" : undefined}>
                      <td>{t(n.ar)}</td>
                      <td>
                        {num(c.nutrition[n.key]!.value, c.nutrition[n.key]!.text)} {t(n.unit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="src">{c.source === "lab" ? t("قيم من تحليل مختبر معتمد") : t("قيم تقديرية من مواصفة الوجبة")}</p>
            </section>
            {NOTE_FIELDS.some((f) => c.notes[f.key]) ? (
              <section className="panel">
                <dl className="notes">
                  {NOTE_FIELDS.filter((f) => c.notes[f.key]).map((f) => (
                    <div key={f.key}>
                      <dt>{t(f.label)}</dt>
                      <dd dir="auto">{t(c.notes[f.key]!)}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}
          </>
        )}
        <section className="panel health">
          <a href="tel:997">{t("إن شعرت بأعراض بعد الأكل فاتصل بالرقم 997")}</a>
        </section>
        <section className="panel" id="rate">
          {rating}
        </section>
      </>
    );
  }

  const privacy = t("لا نجمع أي بيانات شخصية. يُحفظ تقييمك دون اسمك أو رقمك.");
  const title = t("وجبة إفطار صائم");
  const machine = tr.machineUsed();
  return (
    <main className="wrap">
      <header className="top">
        <span className="title">{title}</span>
        {langMenu}
      </header>
      {body}
      <footer className="foot">
        {machine ? <p><span className="badge">{t("ترجمة آلية")}</span></p> : null}
        <p>{privacy}</p>
      </footer>
    </main>
  );
}

