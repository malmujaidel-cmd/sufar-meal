import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { extractFromTables, parseNumber, parseYesNo, publishProblems, readDocx } from "../src/server/word";

const tpl = (name: string) => new Uint8Array(readFileSync(path.join(process.cwd(), "templates", name)));

test("the blank template is recognised and reports what is missing", async () => {
  const { tables } = await readDocx(tpl("قالب-بيانات-الوجبة.docx"));
  const r = extractFromTables(tables);
  assert.equal(r.template, true);
  assert.equal(r.data.mealKey, null);
  assert.ok(publishProblems(r.data).length > 0);
});

test("a prefilled specification file is read by the rules", async () => {
  const { tables } = await readDocx(tpl("مواصفة-musalla_1.docx"));
  const r = extractFromTables(tables);
  assert.equal(r.template, true);
  assert.equal(r.data.mealKey, "musalla_1");
  assert.equal(r.data.supplierNumber, null);
  assert.equal(r.data.source, "spec");
  assert.equal(r.data.components.length, 7);
  assert.equal(r.data.nutrition.kcal?.value, 705);
  // Allergens are left for the supervisor to answer: publication is blocked until then.
  assert.ok(publishProblems(r.data).some((p) => p.includes("مسبّبات الحساسية")));
});

test("every specification file is read with its own meal code", async () => {
  for (const key of ["musalla_1", "musalla_2", "musalla_3", "nusk_1", "nusk_2", "nusk_3"]) {
    const { tables } = await readDocx(tpl(`مواصفة-${key}.docx`));
    const r = extractFromTables(tables);
    assert.equal(r.data.mealKey, key);
    assert.ok(r.data.components.length > 0, key);
    assert.ok((r.data.nutrition.kcal?.value ?? 0) > 0, key);
  }
});

test("numbers and yes/no answers in Arabic or Latin digits", () => {
  assert.equal(parseNumber("٧٠٥ سعرة"), 705);
  assert.equal(parseNumber("12٫5"), 12.5);
  assert.equal(parseNumber("1,250"), 1250);
  assert.equal(parseNumber("—"), null);
  assert.equal(parseYesNo("نعم"), true);
  assert.equal(parseYesNo("لا"), false);
  assert.equal(parseYesNo("Yes"), true);
  assert.equal(parseYesNo(""), null);
  assert.equal(parseYesNo("ربما"), null);
});

test("a non-docx file is refused", async () => {
  await assert.rejects(readDocx(new TextEncoder().encode("hello")));
});
