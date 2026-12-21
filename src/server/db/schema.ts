/**
 * Data of the meal page (m.sufar.org). A system of its own: no link to the supply platform.
 * Meal data comes from Word files the supervisor uploads and approves; ratings come from
 * anonymous diners (no personal data: the device and the address are kept only as keyed hashes).
 */
import { boolean, index, integer, jsonb, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const admins = pgTable("admins", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  totpSecret: text("totp_secret"),
  totpLastStep: integer("totp_last_step"),
  active: boolean("active").notNull().default(true),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha256 of the cookie token
  adminId: uuid("admin_id").notNull().references(() => admins.id),
  mfa: boolean("mfa").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
});

/** One row: the operating settings (Ramadan start, day boundary, languages, trial mode…). */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

/** Supplier numbers 1–8 (the number in the code's link). Names are internal only. */
export const suppliers = pgTable("suppliers", {
  number: integer("number").primaryKey(),
  name: text("name").notNull().default(""),
  active: boolean("active").notNull().default(false),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const files = pgTable("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  mime: text("mime").notNull(),
  size: integer("size").notNull(),
  sha256: text("sha256").notNull(),
  path: text("path").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export interface Component {
  name: string;
  portion: string;
  note: string;
}
export interface NutrientValue {
  text: string;
  value: number | null;
}
export interface AllergenAnswer {
  contains: boolean | null;
  traces: boolean | null;
}

/**
 * Meal content: per meal (supplier null = the general specification) or per meal and supplier.
 * Drafts come from an uploaded Word file; one published row per (meal, supplier).
 */
export const contents = pgTable(
  "contents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mealKey: text("meal_key").notNull(),
    supplierNumber: integer("supplier_number"),
    /** draft | published | archived */
    status: text("status").notNull().default("draft"),
    name: text("name").notNull().default(""),
    /** spec | lab */
    source: text("source").notNull().default("spec"),
    labRef: text("lab_ref").notNull().default(""),
    components: jsonb("components").$type<Component[]>().notNull().default([]),
    nutrition: jsonb("nutrition").$type<Record<string, NutrientValue>>().notNull().default({}),
    allergens: jsonb("allergens").$type<Record<string, AllergenAnswer>>().notNull().default({}),
    notes: jsonb("notes").$type<Record<string, string>>().notNull().default({}),
    /** template | ai | manual */
    extractedBy: text("extracted_by").notNull().default("template"),
    warnings: jsonb("warnings").$type<string[]>().notNull().default([]),
    fileId: uuid("file_id").references(() => files.id),
    createdBy: uuid("created_by").references(() => admins.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    publishedBy: uuid("published_by").references(() => admins.id),
    publishedAt: ts("published_at"),
  },
  (t) => [index("contents_meal").on(t.mealKey, t.supplierNumber, t.status)],
);

/** Meal photos: per meal (supplier null) or per meal and supplier. */
export const photos = pgTable(
  "photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    mealKey: text("meal_key").notNull(),
    supplierNumber: integer("supplier_number"),
    fileId: uuid("file_id").notNull().references(() => files.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("photos_meal").on(t.mealKey, t.supplierNumber)],
);

/**
 * Translations of every text shown to the diner (interface, meal content, allergens), by the
 * Arabic source. machine = translated by AI and not yet reviewed; reviewed = checked by a person.
 */
export const translations = pgTable(
  "translations",
  {
    id: serial("id").primaryKey(),
    lang: text("lang").notNull(),
    sourceHash: text("source_hash").notNull(),
    source: text("source").notNull(),
    /** ui | content | allergen | health */
    kind: text("kind").notNull().default("ui"),
    text: text("text").notNull(),
    status: text("status").notNull().default("machine"),
    reviewedBy: uuid("reviewed_by").references(() => admins.id),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("translations_lang_source").on(t.lang, t.sourceHash)],
);

/** Ratings: one per device, meal and Ramadan day (edited within the same day instead of repeated). */
export const ratings = pgTable(
  "ratings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    /** Ramadan day 1–30; 0 in trial mode outside Ramadan. */
    day: integer("day").notNull(),
    test: boolean("test").notNull().default(false),
    mealKey: text("meal_key").notNull(),
    site: text("site").notNull(),
    supplierNumber: integer("supplier_number"),
    stars: integer("stars").notNull(),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    comment: text("comment").notNull().default(""),
    lang: text("lang").notNull().default("ar"),
    commentAr: text("comment_ar"),
    /** AI suggestion only (taste, quantity, damaged, missing, hygiene, delay, other). */
    category: text("category"),
    deviceHash: text("device_hash").notNull(),
    ipHash: text("ip_hash").notNull(),
  },
  (t) => [uniqueIndex("ratings_device_meal_day").on(t.deviceHash, t.mealKey, t.day, t.test), index("ratings_day").on(t.day, t.site, t.mealKey), index("ratings_created").on(t.createdAt)],
);

/** Append-only record of the supervisor's actions. */
export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  at: ts("at").notNull().defaultNow(),
  adminId: uuid("admin_id"),
  action: text("action").notNull(),
  details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
});
