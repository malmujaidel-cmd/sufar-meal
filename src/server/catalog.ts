/**
 * Fixed vocabulary of the meal page: the six meal models, the two cities, the quick notes, the
 * nutrients and allergens of the Word template, and the languages. Display texts are written in
 * Arabic (the source) and English (built in); every other language comes from the translations
 * table (AI translation, reviewed by a person).
 */

export const SITES = [
  { key: "makkah", ar: "مكة المكرمة", en: "Makkah" },
  { key: "madinah", ar: "المدينة المنورة", en: "Madinah" },
] as const;
export type Site = (typeof SITES)[number]["key"];

export interface MealDef {
  key: string;
  category: "musalla" | "nusk";
  model: 1 | 2 | 3;
  ar: string;
  en: string;
  sites: Site[];
}
export const MEALS: MealDef[] = [
  { key: "musalla_1", category: "musalla", model: 1, ar: "وجبة المصليات ١", en: "Prayer-area meal 1", sites: ["makkah", "madinah"] },
  { key: "musalla_2", category: "musalla", model: 2, ar: "وجبة المصليات ٢", en: "Prayer-area meal 2", sites: ["makkah", "madinah"] },
  { key: "musalla_3", category: "musalla", model: 3, ar: "وجبة المصليات ٣", en: "Prayer-area meal 3", sites: ["makkah", "madinah"] },
  { key: "nusk_1", category: "nusk", model: 1, ar: "وجبة النسك ١", en: "Nusk meal 1", sites: ["makkah"] },
  { key: "nusk_2", category: "nusk", model: 2, ar: "وجبة النسك ٢", en: "Nusk meal 2", sites: ["makkah"] },
  { key: "nusk_3", category: "nusk", model: 3, ar: "وجبة النسك ٣", en: "Nusk meal 3", sites: ["makkah"] },
];
export const mealOf = (key: string) => MEALS.find((m) => m.key === key) ?? null;
export const isSite = (s: unknown): s is Site => SITES.some((x) => x.key === s);

/**
 * Quick notes shown when a diner gives a low rating. The list itself lives in the settings
 * (the supervisor adds, renames, hides and orders them); these are the defaults.
 * `key` never changes once used, so counts stay comparable after a label is reworded.
 * `alert`: notes counted for the spoilage alert on the dashboard.
 */
export interface Tag {
  key: string;
  ar: string;
  active: boolean;
  alert: boolean;
}
export const DEFAULT_TAGS: Tag[] = [
  { key: "taste", ar: "الطعم", active: true, alert: false },
  { key: "quantity", ar: "الكمية", active: true, alert: false },
  { key: "damaged", ar: "الوجبة تالفة", active: true, alert: true },
  { key: "not_sealed", ar: "المغلف غير محكم", active: true, alert: false },
  { key: "missing", ar: "نقص صنف", active: true, alert: false },
];

/** Nutrients in the Word template (label = the template's row label). */
export const NUTRIENTS = [
  { key: "kcal", label: "السعرات (سعرة)", ar: "السعرات", unit: "سعرة" },
  { key: "carbs", label: "الكربوهيدرات (جم)", ar: "الكربوهيدرات", unit: "جم" },
  { key: "protein", label: "البروتين (جم)", ar: "البروتين", unit: "جم" },
  { key: "fat", label: "الدهون (جم)", ar: "الدهون", unit: "جم" },
  { key: "sat_fat", label: "الدهون المشبعة (جم)", ar: "الدهون المشبعة", unit: "جم" },
  { key: "trans_fat", label: "الدهون المتحولة (جم)", ar: "الدهون المتحولة", unit: "جم" },
  { key: "free_sugars", label: "السكريات الحرة (جم)", ar: "السكريات الحرة", unit: "جم" },
  { key: "sodium", label: "الصوديوم (ملجم)", ar: "الصوديوم", unit: "ملجم" },
  { key: "fiber", label: "الألياف (جم)", ar: "الألياف", unit: "جم" },
] as const;

/** Allergens in the Word template (label = the template's row label). */
export const ALLERGENS = [
  { key: "gluten", label: "الحبوب المحتوية على الغلوتين (القمح والشعير والشوفان)", ar: "الغلوتين (القمح والشعير والشوفان)" },
  { key: "milk", label: "الحليب ومشتقاته", ar: "الحليب ومشتقاته" },
  { key: "egg", label: "البيض", ar: "البيض" },
  { key: "tree_nuts", label: "المكسرات (اللوز والجوز وغيرها)", ar: "المكسرات (اللوز والجوز وغيرها)" },
  { key: "peanut", label: "الفول السوداني", ar: "الفول السوداني" },
  { key: "sesame", label: "السمسم", ar: "السمسم" },
  { key: "soy", label: "فول الصويا", ar: "فول الصويا" },
  { key: "fish", label: "الأسماك", ar: "الأسماك" },
  { key: "crustaceans", label: "القشريات", ar: "القشريات" },
  { key: "sulphites", label: "الكبريتيت (10 ملجم/كجم فأكثر)", ar: "الكبريتيت" },
] as const;

export const NOTE_FIELDS = [
  { key: "storage", label: "الحفظ" },
  { key: "consume", label: "الاستهلاك" },
  { key: "extra", label: "تنبيه إضافي" },
] as const;

/** Languages offered (the authority's list). RTL ones are marked. */
export const LANGUAGES = [
  { code: "ar", name: "العربية", rtl: true },
  { code: "en", name: "English", rtl: false },
  { code: "ur", name: "اردو", rtl: true },
  { code: "id", name: "Bahasa Indonesia", rtl: false },
  { code: "ms", name: "Bahasa Melayu", rtl: false },
  { code: "tr", name: "Türkçe", rtl: false },
  { code: "bn", name: "বাংলা", rtl: false },
  { code: "fa", name: "فارسی", rtl: true },
  { code: "fr", name: "Français", rtl: false },
  { code: "ha", name: "Hausa", rtl: false },
  { code: "ru", name: "Русский", rtl: false },
] as const;
export const RTL_LANGS = new Set(["ar", "ur", "fa", "he", "ps", "sd", "ug", "ckb", "dv", "yi"]);
export const isRtl = (lang: string) => RTL_LANGS.has(lang);

/**
 * Interface texts (Arabic source → English). The Arabic text is the key everywhere; other
 * languages are looked up by it in the translations table.
 */
export const UI: Record<string, string> = {
  "وجبة إفطار صائم": "Iftar meal",
  "اختر وجبتك": "Choose your meal",
  "وجبة اليوم": "Today's meal",
  "وجبتي مختلفة": "My meal is different",
  "كل الوجبات": "All meals",
  "أين استلمت وجبتك؟": "Where did you receive your meal?",
  "المكونات": "Ingredients",
  "القيم الغذائية للوجبة كاملة": "Nutrition facts for the whole meal",
  "قيم تقديرية من مواصفة الوجبة": "Estimated values from the meal specification",
  "قيم من تحليل مختبر معتمد": "Values from an accredited laboratory analysis",
  "مسبّبات الحساسية": "Allergens",
  "يحتوي على": "Contains",
  "قد يحتوي على آثار من": "May contain traces of",
  "لا يحتوي على مسبّبات الحساسية الشائعة": "Contains none of the common allergens",
  "لم تُحدَّد مسبّبات الحساسية لهذه الوجبة بعد": "Allergens for this meal have not been specified yet",
  "إن شعرت بأعراض بعد الأكل فاتصل بالرقم 997": "If you feel unwell after eating, call 997",
  "قيّم وجبتك": "Rate your meal",
  "تقييمك العام": "Your overall rating",
  "ما الذي لم يعجبك؟ (اختياري)": "What did you not like? (optional)",
  "تعليق (اختياري)": "Comment (optional)",
  "إرسال التقييم": "Send rating",
  "شكرًا لك، وصل تقييمك": "Thank you, your rating was received",
  "تقبّل الله صيامك": "May Allah accept your fast",
  "يمكنك تعديل تقييمك لهذه الوجبة اليوم": "You can change your rating of this meal today",
  "التقييم متاح خلال شهر رمضان": "Rating is open during Ramadan",
  "اللغة": "Language",
  "ترجمة آلية": "Machine translation",
  "لا نجمع أي بيانات شخصية. يُحفظ تقييمك دون اسمك أو رقمك.": "We collect no personal data. Your rating is kept without your name or number.",
  "اختر عدد النجوم": "Choose the number of stars",
  "تغيير المدينة": "Change city",
  "الطعم": "Taste",
  "الكمية": "Quantity",
  "الوجبة تالفة": "Meal spoiled",
  "المغلف غير محكم": "Package not sealed",
  "نقص صنف": "Item missing",
  "مكة المكرمة": "Makkah",
  "المدينة المنورة": "Madinah",
  "وجبة المصليات ١": "Prayer-area meal 1",
  "وجبة المصليات ٢": "Prayer-area meal 2",
  "وجبة المصليات ٣": "Prayer-area meal 3",
  "وجبة النسك ١": "Nusk meal 1",
  "وجبة النسك ٢": "Nusk meal 2",
  "وجبة النسك ٣": "Nusk meal 3",
  "السعرات": "Calories",
  "الكربوهيدرات": "Carbohydrates",
  "البروتين": "Protein",
  "الدهون": "Fat",
  "الدهون المشبعة": "Saturated fat",
  "الدهون المتحولة": "Trans fat",
  "السكريات الحرة": "Free sugars",
  "الصوديوم": "Sodium",
  "الألياف": "Fibre",
  "سعرة": "kcal",
  "جم": "g",
  "ملجم": "mg",
  "الغلوتين (القمح والشعير والشوفان)": "Gluten (wheat, barley, oats)",
  "الحليب ومشتقاته": "Milk and dairy",
  "البيض": "Egg",
  "المكسرات (اللوز والجوز وغيرها)": "Tree nuts (almond, walnut and others)",
  "الفول السوداني": "Peanut",
  "السمسم": "Sesame",
  "فول الصويا": "Soy",
  "الأسماك": "Fish",
  "القشريات": "Crustaceans",
  "الكبريتيت": "Sulphites",
  "الحفظ": "Storage",
  "الاستهلاك": "Consumption",
  "تنبيه إضافي": "Note",
  "وجبات المصليات": "Prayer-area meals",
  "وجبات النسك": "Nusk meals",
  "تعديل تقييمي": "Change my rating",
  "تعذّر إرسال التقييم، تحقق من اختياراتك وحاول مرة أخرى": "The rating could not be sent. Check your choices and try again",
  "محاولات كثيرة من هذه الشبكة، حاول بعد قليل": "Too many attempts from this network. Please try again shortly",
  "التقييم مغلق الآن": "Rating is closed now",
  "رجوع": "Back",
  "معلومات الوجبة غير متاحة الآن": "Meal information is not available yet",
};

/** Texts whose translation is a health matter: reviewed by a specialist before publication. */
export const HEALTH_TEXTS = new Set<string>([
  ...ALLERGENS.map((a) => a.ar),
  "مسبّبات الحساسية",
  "يحتوي على",
  "قد يحتوي على آثار من",
  "لا يحتوي على مسبّبات الحساسية الشائعة",
  "لم تُحدَّد مسبّبات الحساسية لهذه الوجبة بعد",
  "إن شعرت بأعراض بعد الأكل فاتصل بالرقم 997",
]);
