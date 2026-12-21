import { getDb } from "@/server/db";
import { getSettings } from "@/server/settings";
import { LANGUAGES } from "@/server/catalog";
import { Flash } from "../../flash";
import { saveSettingsAction } from "../../actions";

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const s = await getSettings(getDb());
  return (
    <>
      <h1>الإعدادات</h1>
      <Flash sp={sp} />
      <form action={saveSettingsAction}>
        <div className="card">
          <h2>أيام رمضان ووجبة اليوم</h2>
          <div className="row">
            <label className="f">
              <span>أول رمضان (ميلادي)</span>
              <input type="date" name="ramadanStart" defaultValue={s.ramadanStart ?? ""} />
            </label>
            <label className="f">
              <span>عدد الأيام</span>
              <select name="days" defaultValue={s.days}>
                <option value={29}>29</option>
                <option value={30}>30</option>
              </select>
            </label>
            <label className="f">
              <span>ساعة تغيّر اليوم (بتوقيت الرياض)</span>
              <input type="number" name="boundaryHour" min={0} max={23} defaultValue={s.boundaryHour} style={{ width: 90 }} />
            </label>
            <label className="f">
              <span>أيام كل نموذج في التناوب</span>
              <input type="number" name="rotation" min={1} max={10} defaultValue={s.rotation} style={{ width: 90 }} />
            </label>
          </div>
          <p className="muted">
            اليوم الأول يبدأ عند ساعة التغيّر من أول رمضان، فالمسح بعد منتصف الليل أو وقت السحور يُحسب لإفطار اليوم السابق. النماذج تتناوب: ١ ثم ٢ ثم ٣.
          </p>
        </div>
        <div className="card">
          <h2>اللغات</h2>
          <div className="row">
            {LANGUAGES.map((l) => (
              <label key={l.code} style={{ minWidth: 150 }}>
                <input type="checkbox" name={`lang_${l.code}`} defaultChecked={s.languages.includes(l.code)} disabled={l.code === "ar" || l.code === "en"} /> {l.name}{" "}
                <span className="muted">{l.code}</span>
              </label>
            ))}
          </div>
          <label className="f" style={{ marginTop: 12 }}>
            <input type="checkbox" name="autoTranslate" defaultChecked={s.autoTranslate} /> ترجمة آلية للغات الجوال غير المدرجة عند أول طلب (تظهر بالإنجليزية حتى تجهز)
          </label>
        </div>
        <div className="card">
          <h2>التقييم</h2>
          <label className="f">
            <input type="checkbox" name="trialMode" defaultChecked={s.trialMode} /> وضع التجربة: قبول التقييمات خارج رمضان وتعليمها «تجريبية»
          </label>
          <label className="f">
            <span>تنبيه التلف: عدد ملاحظات «الوجبة تالفة» في المدينة خلال ساعة</span>
            <input type="number" name="damageAlert" min={1} defaultValue={s.damageAlert} style={{ width: 90 }} />
          </label>
        </div>
        <div className="card">
          <h2>العنوان</h2>
          <label className="f">
            <span>العنوان الأساسي في الرموز</span>
            <input name="baseUrl" defaultValue={s.baseUrl} dir="ltr" style={{ width: 300 }} />
          </label>
          <p className="muted">تغييره يغيّر الرموز الجديدة فقط؛ المطبوع يبقى على عنوانه.</p>
        </div>
        <button type="submit">حفظ الإعدادات</button>
      </form>
    </>
  );
}
