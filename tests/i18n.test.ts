import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { close, freshDb } from "./helpers/db";
import type { Db } from "../src/server/db";
import { coverage, negotiate, readyLanguages, saveTranslation, translateMissing, translator, baseLang } from "../src/server/i18n";
import { setAi, type AiProvider } from "../src/server/ai";
import { UI } from "../src/server/catalog";

let db: Db;
before(async () => {
  db = await freshDb();
});
after(async () => {
  setAi(null);
  await close();
});

const offered = ["ar", "en", "ur", "id"];

test("the language follows the phone, then the page's choice", () => {
  const ready = new Set(["ar", "en", "ur"]);
  assert.equal(negotiate("ur-PK,ur;q=0.9,en;q=0.8", null, offered, ready, true).lang, "ur");
  assert.equal(negotiate("id-ID", null, offered, ready, true).lang, "id");
  assert.equal(negotiate("fr-FR,en;q=0.5", null, offered, ready, false).lang, "en");
  assert.equal(negotiate("ar-SA", "en", offered, ready, true).lang, "en");
  assert.equal(negotiate(null, null, offered, ready, true).lang, "ar");
  // A language outside the list is translated on first request, in English meanwhile.
  assert.deepEqual(negotiate("sw-KE", null, offered, ready, true), { lang: "en", wanted: "sw" });
  assert.deepEqual(negotiate("sw-KE", null, offered, ready, false), { lang: "en", wanted: null });
  assert.equal(baseLang("zh-TW"), "zh-Hant");
  assert.equal(baseLang("<script>"), "");
});

test("English interface texts are built in; other languages fall back to English", async () => {
  const en = await translator(db, "en");
  assert.equal(en.t("قيّم وجبتك"), "Rate your meal");
  const ur = await translator(db, "ur");
  assert.equal(ur.t("قيّم وجبتك"), "Rate your meal");
  assert.equal(ur.rtl, true);
  assert.equal(ur.machineUsed(), false);
});

test("missing texts are machine-translated, labelled machine until reviewed", async () => {
  const seen: string[][] = [];
  const fake: AiProvider = {
    name: "fake",
    translate: async (texts, lang) => {
      seen.push(texts);
      return texts.map((t) => `${lang}:${t}`);
    },
    comment: async () => ({ lang: "ar", ar: "", category: "other" }),
    readMeal: async () => ({}),
  };
  setAi(fake);
  const n = await translateMissing(db, "ur");
  assert.ok(n >= Object.keys(UI).length);
  assert.equal(await translateMissing(db, "ur"), 0, "nothing twice");
  const ur = await translator(db, "ur");
  assert.equal(ur.t("قيّم وجبتك"), "ur:قيّم وجبتك");
  assert.equal(ur.machineUsed(), true);
  assert.ok((await readyLanguages(db)).has("ur"));
  const cov = await coverage(db, "ur");
  assert.equal(cov.translated, cov.total);
  assert.ok(cov.healthPending > 0, "allergen and health texts await review");
});

test("a reviewed translation is shown without the machine label", async () => {
  const { admins } = await import("../src/server/db/schema");
  const [a] = await db.insert(admins).values({ email: "r@example.com", name: "مراجع", passwordHash: "x" }).returning();
  await saveTranslation(db, "id", "قيّم وجبتك", "Nilai makanan Anda", a!.id);
  const id = await translator(db, "id");
  assert.equal(id.t("قيّم وجبتك"), "Nilai makanan Anda");
  assert.equal(id.machineUsed(), false);
});
