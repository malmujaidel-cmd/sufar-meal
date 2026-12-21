// Builds the Word template for meal data (blank) and one prefilled file per meal from the
// current specification (for review before upload). The platform reads these tables by their
// labels, so labels and column order must not change.
const fs = require("fs");
const path = require("path");
const {
  Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ShadingType,
  AlignmentType, BorderStyle, HeadingLevel,
} = require("docx");

const OUT = path.join(__dirname, "..", "templates");
const seed = JSON.parse(fs.readFileSync(path.join(__dirname, "spec-seed.json"), "utf8"));
const FONT = "Arial";
const W = 9360; // A4 with 1" margins ≈ 9026; keep 9000
const TW = 9000;

// Labels the parser looks for (src/lib/word-template.ts keeps the same list).
const NUTRIENTS = [
  ["kcal", "السعرات (سعرة)"],
  ["carbs", "الكربوهيدرات (جم)"],
  ["protein", "البروتين (جم)"],
  ["fat", "الدهون (جم)"],
  ["sat_fat", "الدهون المشبعة (جم)"],
  ["trans_fat", "الدهون المتحولة (جم)"],
  ["free_sugars", "السكريات الحرة (جم)"],
  ["sodium", "الصوديوم (ملجم)"],
  ["fiber", "الألياف (جم)"],
];
const ALLERGENS = [
  "الحبوب المحتوية على الغلوتين (القمح والشعير والشوفان)",
  "الحليب ومشتقاته",
  "البيض",
  "المكسرات (اللوز والجوز وغيرها)",
  "الفول السوداني",
  "السمسم",
  "فول الصويا",
  "الأسماك",
  "القشريات",
  "الكبريتيت (10 ملجم/كجم فأكثر)",
];

const t = (text, o = {}) => new TextRun({ text: String(text ?? ""), font: FONT, size: o.size ?? 22, bold: o.bold, color: o.color, rightToLeft: true });
const p = (text, o = {}) => new Paragraph({ bidirectional: true, alignment: o.align ?? AlignmentType.RIGHT, spacing: { before: o.before ?? 0, after: o.after ?? 80 }, children: [t(text, o)] });
const border = { style: BorderStyle.SINGLE, size: 4, color: "8A8A8A" };
const borders = { top: border, bottom: border, left: border, right: border };
const cell = (text, width, o = {}) =>
  new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders,
    shading: o.head ? { type: ShadingType.CLEAR, fill: "E8EEF4", color: "auto" } : o.fill ? { type: ShadingType.CLEAR, fill: o.fill, color: "auto" } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [p(text, { bold: o.head || o.bold, after: 0, color: o.color })],
  });
const table = (widths, rows) =>
  new Table({
    width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA },
    columnWidths: widths,
    visuallyRightToLeft: true,
    rows: rows.map((r, i) => new TableRow({ tableHeader: i === 0, children: r })),
  });
const h = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, bidirectional: true, alignment: AlignmentType.RIGHT, children: [t(text, { size: 26, bold: true })] });

function build(meal) {
  const fill = meal ? "FFFFFF" : "FFFDE7";
  const kv = (label, value) => [cell(label, 3200, { bold: true }), cell(value ?? "", 5800, { fill })];
  const n = meal?.nutrition ?? {};
  const comps = meal?.components ?? Array.from({ length: 8 }, () => ({ ar: "", portion: "" }));
  const children = [
    new Paragraph({ heading: HeadingLevel.HEADING_1, bidirectional: true, alignment: AlignmentType.RIGHT, children: [t("بيانات الوجبة — صفحة الوجبة m.sufar.org", { size: 32, bold: true })] }),
    p("يُملأ ملف لكل وجبة، أو لكل وجبة ومورد. تُملأ الخانات الصفراء فقط، ولا تُغيَّر عناوين الجداول ولا ترتيب أعمدتها ولا صفوف القيم الغذائية ومسبّبات الحساسية، لأن المنصة تقرأ الجداول بعناوينها. يراجع المشرف ما تستخرجه المنصة قبل النشر.", { size: 20, color: "444444", after: 200 }),
    h("1. بيانات الوجبة"),
    table([3200, 5800], [
      [cell("البند", 3200, { head: true }), cell("القيمة", 5800, { head: true })],
      kv("رمز الوجبة", meal?.key ?? "musalla_1 أو musalla_2 أو musalla_3 أو nusk_1 أو nusk_2 أو nusk_3"),
      kv("اسم الوجبة", meal?.ar ?? ""),
      kv("رقم المورد", meal ? "" : "فارغ لبيانات المواصفة العامة، أو رقم من 1 إلى 8"),
      kv("مصدر القيم الغذائية", meal ? "المواصفة" : "المواصفة، أو تحليل مختبر"),
      kv("مرجع التحليل", meal ? "" : "اسم المختبر ورقم التقرير وتاريخه، إن كان المصدر تحليل مختبر"),
    ]),
    h("2. المكونات"),
    table([3600, 2800, 2600], [
      [cell("الصنف", 3600, { head: true }), cell("الحصة", 2800, { head: true }), cell("ملاحظة", 2600, { head: true })],
      ...comps.map((c) => [cell(c.ar, 3600, { fill }), cell(c.portion, 2800, { fill }), cell("", 2600, { fill })]),
    ]),
    p("أضف صفوفًا أو احذف الفارغ منها حسب عدد الأصناف.", { size: 18, color: "666666", before: 60 }),
    h("3. القيم الغذائية للوجبة كاملة"),
    table([5000, 4000], [
      [cell("العنصر", 5000, { head: true }), cell("القيمة", 4000, { head: true })],
      ...NUTRIENTS.map(([k, label]) => [cell(label, 5000, { bold: true }), cell(n[k] ?? "", 4000, { fill })]),
    ]),
    h("4. مسبّبات الحساسية"),
    table([4600, 2200, 2200], [
      [cell("المسبّب", 4600, { head: true }), cell("يحتوي (نعم/لا)", 2200, { head: true }), cell("قد يحتوي آثارًا (نعم/لا)", 2200, { head: true })],
      ...ALLERGENS.map((a) => [cell(a, 4600, { bold: true }), cell("", 2200, { fill: "FFFDE7" }), cell("", 2200, { fill: "FFFDE7" })]),
    ]),
    p("تُملأ من بطاقات المنتجات المعتمدة، ولا يُترك صف فارغًا.", { size: 18, color: "666666", before: 60 }),
    h("5. ملاحظات للمستهلك"),
    table([3200, 5800], [
      [cell("البند", 3200, { head: true }), cell("القيمة", 5800, { head: true })],
      kv("الحفظ", ""),
      kv("الاستهلاك", ""),
      kv("تنبيه إضافي", ""),
    ]),
  ];
  return new Document({
    styles: {
      default: { document: { run: { font: FONT, size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 32, bold: true }, paragraph: { spacing: { before: 0, after: 160 }, keepNext: true } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { font: FONT, size: 26, bold: true }, paragraph: { spacing: { before: 280, after: 120 }, keepNext: true } },
      ],
    },
    sections: [{ properties: { page: { margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } }, children }],
  });
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "قالب-بيانات-الوجبة.docx"), await Packer.toBuffer(build(null)));
  for (const m of seed.meals) fs.writeFileSync(path.join(OUT, `مواصفة-${m.key}.docx`), await Packer.toBuffer(build(m)));
  console.log("ok", fs.readdirSync(OUT));
})();
void W; void TW;
