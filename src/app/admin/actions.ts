"use server";
/**
 * Every admin action: signed-in (password + authenticator), same origin, audited.
 * Results come back as ?ok= / ?err= on the page the form was on.
 */
import { redirect } from "next/navigation";
import { after } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { admins, suppliers } from "@/server/db/schema";
import { audit } from "@/server/audit";
import { verifyPassword } from "@/server/auth/password";
import { generateTotpSecret, verifyTotp } from "@/server/auth/totp";
import {
  clearPendingSecret,
  clientIp,
  createSession,
  currentSession,
  endSession,
  pendingSecret,
  requireAdmin,
  sameOrigin,
  setPendingSecret,
} from "@/server/auth/session";
import { clearFailures, recordFailure, underLimit } from "@/server/rate-limit";
import { addPhoto, ContentProblem, copyToDraft, deleteDraft, draftFromWord, publish, removePhoto, unpublish, updateDraft } from "@/server/content";
import { FileProblem } from "@/server/storage";
import { getSettings, saveSettings, settingsProblems, type Settings } from "@/server/settings";
import { saveTranslation, translateMissing } from "@/server/i18n";
import { processComments } from "@/server/ratings";
import { AiUnavailable } from "@/server/ai";
import { ALLERGENS, LANGUAGES, MEALS, NOTE_FIELDS, NUTRIENTS } from "@/server/catalog";
import { parseNumber, parseYesNo, type MealData } from "@/server/word";

const go = (path: string, kind: "ok" | "err", text: string): never => {
  const sep = path.includes("?") ? "&" : "?";
  redirect(`${path}${sep}${kind}=${encodeURIComponent(text)}`);
};

async function guard() {
  if (!(await sameOrigin())) redirect("/admin/login");
  return requireAdmin();
}

/* ------------------------------- Login -------------------------------- */

export async function login(form: FormData) {
  if (!(await sameOrigin())) redirect("/admin/login");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const key = `login:${email}|${await clientIp()}`;
  if (!underLimit(key, 5, 15 * 60_000)) go("/admin/login", "err", "محاولات كثيرة. انتظر 15 دقيقة ثم حاول.");
  const db = getDb();
  const [admin] = await db.select().from(admins).where(eq(admins.email, email));
  const ok = admin?.active && (await verifyPassword(password, admin.passwordHash));
  if (!admin || !ok) {
    recordFailure(key);
    await audit(db, admin?.id ?? null, "admin.login_failed", { email });
    go("/admin/login", "err", "البريد أو كلمة المرور غير صحيحة.");
  }
  clearFailures(key);
  await createSession(db, admin!.id, false);
  redirect("/admin/login/totp");
}

export async function startEnrol() {
  const s = await currentSession();
  if (!s) redirect("/admin/login");
  if (s.admin.totpSecret) redirect("/admin/login/totp");
  await setPendingSecret(s.admin.id, generateTotpSecret());
  redirect("/admin/login/totp");
}

export async function verifyCode(form: FormData) {
  if (!(await sameOrigin())) redirect("/admin/login");
  const db = getDb();
  const s = await currentSession(db);
  if (!s) redirect("/admin/login");
  const code = String(form.get("code") ?? "");
  const key = `totp:${s.admin.id}`;
  if (!underLimit(key, 5, 15 * 60_000)) go("/admin/login/totp", "err", "محاولات كثيرة. انتظر 15 دقيقة ثم حاول.");
  let secret = s.admin.totpSecret;
  const enrolling = !secret;
  if (enrolling) secret = await pendingSecret(s.admin.id);
  if (!secret) go("/admin/login/totp", "err", "انتهت مهلة الإعداد. ابدأ من جديد.");
  const r = verifyTotp(secret!, code, new Date(), enrolling ? null : s.admin.totpLastStep);
  if (!r.ok) {
    recordFailure(key);
    go("/admin/login/totp", "err", "الرمز غير صحيح.");
  }
  clearFailures(key);
  await db
    .update(admins)
    .set({ totpSecret: secret!, totpLastStep: (r as { step: number }).step })
    .where(eq(admins.id, s.admin.id));
  if (enrolling) {
    await clearPendingSecret();
    await audit(db, s.admin.id, "admin.totp_enrolled");
  }
  await endSession(db);
  await createSession(db, s.admin.id, true);
  await audit(db, s.admin.id, "admin.login");
  redirect("/admin");
}

export async function logout() {
  const db = getDb();
  const s = await currentSession(db);
  if (s) await audit(db, s.admin.id, "admin.logout");
  await endSession(db);
  redirect("/admin/login");
}

/* ------------------------------- Meals -------------------------------- */

export async function uploadWord(form: FormData) {
  const admin = await guard();
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) go("/admin/meals", "err", "اختر ملف Word.");
  let id = "";
  try {
    const row = await draftFromWord(getDb(), admin.id, (file as File).name, new Uint8Array(await (file as File).arrayBuffer()));
    id = row.id;
  } catch (e) {
    if (e instanceof FileProblem || e instanceof ContentProblem) go("/admin/meals", "err", e.message);
    throw e;
  }
  go(`/admin/meals/${id}`, "ok", "قُرئ الملف وأُنشئت مسودة. راجعها ثم انشرها.");
}

function mealDataFrom(form: FormData): MealData {
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const supplierRaw = s("supplierNumber");
  const components = s("components")
    .split(/\r?\n/)
    .map((line) => line.split("|").map((x) => x.trim()))
    .filter((p) => p[0])
    .map(([name = "", portion = "", note = ""]) => ({ name, portion, note }));
  const nutrition: MealData["nutrition"] = {};
  for (const n of NUTRIENTS) {
    const text = s(`nut_${n.key}`);
    if (text) nutrition[n.key] = { text, value: parseNumber(text) };
  }
  const allergens: MealData["allergens"] = {};
  for (const a of ALLERGENS) allergens[a.key] = { contains: parseYesNo(s(`al_${a.key}`)), traces: parseYesNo(s(`tr_${a.key}`)) };
  const notes: Record<string, string> = {};
  for (const f of NOTE_FIELDS) if (s(`note_${f.key}`)) notes[f.key] = s(`note_${f.key}`);
  return {
    mealKey: MEALS.some((m) => m.key === s("mealKey")) ? s("mealKey") : null,
    name: s("name"),
    supplierNumber: supplierRaw ? Number(supplierRaw) : null,
    source: s("source") === "lab" ? "lab" : "spec",
    labRef: s("labRef"),
    components,
    nutrition,
    allergens,
    notes,
  };
}

export async function saveDraft(form: FormData) {
  const admin = await guard();
  const id = String(form.get("id"));
  const then = String(form.get("then") ?? "");
  const db = getDb();
  try {
    await updateDraft(db, admin.id, id, mealDataFrom(form));
    if (then === "publish") {
      await publish(db, admin.id, id);
      after(() => translateAllConfigured());
      go(`/admin/meals/${id}`, "ok", "نُشرت بيانات الوجبة، وبدأت ترجمتها إلى اللغات المعتمدة.");
    }
  } catch (e) {
    if (e instanceof ContentProblem) go(`/admin/meals/${id}`, "err", e.message);
    throw e;
  }
  go(`/admin/meals/${id}`, "ok", "حُفظت المسودة.");
}

async function translateAllConfigured() {
  const db = getDb();
  const s = await getSettings(db);
  for (const lang of s.languages.filter((l) => l !== "ar")) {
    try {
      await translateMissing(db, lang);
    } catch (e) {
      console.error(`translation ${lang} failed:`, (e as Error).message);
      if (e instanceof AiUnavailable) return;
    }
  }
}

export async function contentAction(form: FormData) {
  const admin = await guard();
  const id = String(form.get("id"));
  const op = String(form.get("op"));
  const db = getDb();
  try {
    if (op === "delete") {
      await deleteDraft(db, admin.id, id);
      go("/admin/meals", "ok", "حُذفت المسودة.");
    }
    if (op === "unpublish") {
      await unpublish(db, admin.id, id);
      go(`/admin/meals/${id}`, "ok", "أُوقف النشر. تعرض الصفحة المواصفة العامة إن وُجدت.");
    }
    if (op === "copy") {
      const row = await copyToDraft(db, admin.id, id);
      go(`/admin/meals/${row.id}`, "ok", "أُنشئت مسودة من المحتوى للتعديل.");
    }
  } catch (e) {
    if (e instanceof ContentProblem) go(`/admin/meals/${id}`, "err", e.message);
    throw e;
  }
  go("/admin/meals", "err", "إجراء غير معروف.");
}

/* ------------------------------- Photos -------------------------------- */

export async function uploadPhoto(form: FormData) {
  const admin = await guard();
  const file = form.get("file");
  const meal = String(form.get("mealKey") ?? "");
  const sup = String(form.get("supplierNumber") ?? "");
  if (!(file instanceof File) || !file.size) go("/admin/photos", "err", "اختر صورة.");
  try {
    await addPhoto(getDb(), admin.id, meal, sup ? Number(sup) : null, (file as File).name, new Uint8Array(await (file as File).arrayBuffer()));
  } catch (e) {
    if (e instanceof FileProblem || e instanceof ContentProblem) go("/admin/photos", "err", e.message);
    throw e;
  }
  go("/admin/photos", "ok", "أُضيفت الصورة. تظهر أحدث صورة لكل وجبة.");
}

export async function deletePhoto(form: FormData) {
  const admin = await guard();
  await removePhoto(getDb(), admin.id, String(form.get("id")));
  go("/admin/photos", "ok", "حُذفت الصورة.");
}

/* ------------------------------- Suppliers -------------------------------- */

export async function saveSuppliers(form: FormData) {
  const admin = await guard();
  const db = getDb();
  const out: Array<{ number: number; name: string; active: boolean }> = [];
  for (let n = 1; n <= 8; n++) {
    const name = String(form.get(`name_${n}`) ?? "").trim().slice(0, 120);
    const active = form.get(`active_${n}`) === "on";
    out.push({ number: n, name, active });
    await db
      .insert(suppliers)
      .values({ number: n, name, active })
      .onConflictDoUpdate({ target: suppliers.number, set: { name, active, updatedAt: new Date() } });
  }
  await audit(db, admin.id, "supplier.saved", { suppliers: out });
  go("/admin/suppliers", "ok", "حُفظت بيانات الموردين.");
}

/* ------------------------------- Settings -------------------------------- */

export async function saveSettingsAction(form: FormData) {
  const admin = await guard();
  const db = getDb();
  const cur = await getSettings(db);
  const s = (k: string) => String(form.get(k) ?? "").trim();
  const next: Settings = {
    ...cur,
    ramadanStart: s("ramadanStart") || null,
    days: Number(s("days")),
    boundaryHour: Number(s("boundaryHour")),
    rotation: Number(s("rotation")),
    languages: ["ar", "en", ...LANGUAGES.map((l) => l.code).filter((c) => c !== "ar" && c !== "en" && form.get(`lang_${c}`) === "on")],
    autoTranslate: form.get("autoTranslate") === "on",
    trialMode: form.get("trialMode") === "on",
    damageAlert: Number(s("damageAlert")),
    issueStars: Number(s("issueStars")),
    tags: tagsFrom(form, cur.tags),
    baseUrl: s("baseUrl").replace(/\/+$/, ""),
  };
  const problems = settingsProblems(next);
  if (problems.length) go("/admin/settings", "err", problems.join(" "));
  await saveSettings(db, next);
  await audit(db, admin.id, "settings.saved", { before: cur, after: next });
  // A new or reworded quick note is translated into the configured languages.
  if (next.tags.some((t) => t.active && !cur.tags.some((c) => c.ar === t.ar))) after(() => translateAllConfigured());
  go("/admin/settings", "ok", "حُفظت الإعدادات.");
}

/** The quick notes table of the settings form: existing rows keep their key; new rows get one. */
function tagsFrom(form: FormData, current: Settings["tags"]): Settings["tags"] {
  const count = Math.min(40, Number(form.get("tag_count")) || 0);
  const rows: Array<Settings["tags"][number] & { order: number }> = [];
  for (let i = 0; i < count; i++) {
    const ar = String(form.get(`tag_ar_${i}`) ?? "").trim();
    const existing = String(form.get(`tag_key_${i}`) ?? "");
    const known = current.find((t) => t.key === existing);
    if (!known && !ar) continue; // an unused blank row
    const key = known ? known.key : `t${Date.now().toString(36)}${i}`;
    rows.push({ key, ar, active: form.get(`tag_active_${i}`) === "on", alert: form.get(`tag_alert_${i}`) === "on", order: Number(form.get(`tag_order_${i}`)) || i + 1 });
  }
  return rows.sort((a, b) => a.order - b.order).map(({ order: _o, ...t }) => t);
}

/* ------------------------------- Translations -------------------------------- */

export async function generateTranslations(form: FormData) {
  const admin = await guard();
  const lang = String(form.get("lang") ?? "");
  if (!/^[a-z]{2,3}(-[A-Za-z]{2,8})?$/.test(lang) || lang === "ar") go("/admin/translations", "err", "لغة غير صالحة.");
  const db = getDb();
  let n = 0;
  try {
    n = await translateMissing(db, lang);
  } catch (e) {
    if (e instanceof AiUnavailable) go(`/admin/translations?lang=${lang}`, "err", "خدمة الترجمة غير متاحة الآن.");
    throw e;
  }
  await audit(db, admin.id, "translation.generated", { lang, count: n });
  go(`/admin/translations?lang=${lang}`, "ok", n ? `أُضيفت ${n} ترجمة آلية. راجع نصوص الحساسية والصحة أولًا.` : "لا نصوص ناقصة في هذه اللغة.");
}

export async function saveTranslationAction(form: FormData) {
  const admin = await guard();
  const lang = String(form.get("lang") ?? "");
  const source = String(form.get("source") ?? "");
  const text = String(form.get("text") ?? "").trim();
  const kind = String(form.get("kind") ?? "");
  if (!lang || !source || !text) go(`/admin/translations?lang=${lang}`, "err", "النص مطلوب.");
  const db = getDb();
  const reviewed = form.get("reviewed") === "on";
  await saveTranslation(db, lang, source, text, reviewed ? admin.id : null);
  await audit(db, admin.id, "translation.saved", { lang, source, text, reviewed });
  go(`/admin/translations?lang=${lang}${kind ? `&kind=${kind}` : ""}#t`, "ok", "حُفظت الترجمة.");
}

/* ------------------------------- Comments -------------------------------- */

export async function processCommentsAction() {
  const admin = await guard();
  const db = getDb();
  const n = await processComments(db, 200);
  await audit(db, admin.id, "ratings.comments_processed", { count: n });
  go("/admin/comments", n ? "ok" : "err", n ? `تُرجم وصُنّف ${n} تعليقًا.` : "لم يُعالَج أي تعليق (لا تعليقات معلّقة أو الخدمة غير متاحة).");
}
