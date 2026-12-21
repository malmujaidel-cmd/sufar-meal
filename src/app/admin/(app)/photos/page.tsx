import { desc } from "drizzle-orm";
import { getDb } from "@/server/db";
import { photos } from "@/server/db/schema";
import { MEALS } from "@/server/catalog";
import { Flash } from "../../flash";
import { deletePhoto, uploadPhoto } from "../../actions";

export default async function Photos({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rows = await getDb().select().from(photos).orderBy(desc(photos.createdAt));
  return (
    <>
      <h1>صور الوجبات</h1>
      <Flash sp={sp} />
      <div className="card">
        <h2>إضافة صورة</h2>
        <p className="muted">صورة عامة لكل وجبة، وصورة خاصة بمورد بعد اعتماد عيناته إن رغبت. تظهر أحدث صورة. JPG أو PNG أو WebP حتى 5 ميجابايت.</p>
        <form action={uploadPhoto} className="row">
          <select name="mealKey" required defaultValue="">
            <option value="" disabled>
              الوجبة
            </option>
            {MEALS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.ar}
              </option>
            ))}
          </select>
          <select name="supplierNumber" defaultValue="">
            <option value="">عامة (كل الموردين)</option>
            {Array.from({ length: 8 }, (_, i) => (
              <option key={i} value={i + 1}>
                المورد {i + 1}
              </option>
            ))}
          </select>
          <input type="file" name="file" accept="image/jpeg,image/png,image/webp" required />
          <button type="submit">رفع</button>
        </form>
      </div>
      {MEALS.map((m) => {
        const mine = rows.filter((r) => r.mealKey === m.key);
        return (
          <div className="card" key={m.key}>
            <h2>{m.ar}</h2>
            {mine.length ? (
              <div className="thumbs">
                {mine.map((p) => (
                  <figure key={p.id}>
                    <img src={`/p/${p.fileId}`} alt="" />
                    <figcaption className="row" style={{ justifyContent: "space-between" }}>
                      <span className="muted">{p.supplierNumber === null ? "عامة" : `المورد ${p.supplierNumber}`}</span>
                      <form action={deletePhoto}>
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" className="danger" style={{ padding: "2px 10px" }}>
                          حذف
                        </button>
                      </form>
                    </figcaption>
                  </figure>
                ))}
              </div>
            ) : (
              <p className="muted">لا صور.</p>
            )}
          </div>
        );
      })}
    </>
  );
}
