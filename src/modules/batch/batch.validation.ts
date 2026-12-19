import { z } from "zod";
import { BATCH_STATUS, CROP_CATEGORIES } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { objectId } from "../../middlewares/objectIdParam.js";

/* ── Public listing (Challenges 1 + 3) ─────────────────────────────────────── */
/** The ONLY sort keys the catalogue accepts; each maps to a fixed sort spec in batch.service (never a client field name). */
export const BATCH_SORTS = ["newest", "price-asc", "price-desc", "harvest-asc"] as const;
export type BatchSort = (typeof BATCH_SORTS)[number];

export const BATCH_PAGE_DEFAULT_LIMIT = 9;
export const BATCH_PAGE_MAX_LIMIT = 24;
/** Deep pages are never useful in a harvest catalogue; capping them keeps skip() bounded. */
export const BATCH_PAGE_MAX = 1000;

/** A repeated key (?sort=a&sort=b) arrives as an array: use the first value. "" means "not set". */
const firstValue = (v: unknown) => {
  const one = Array.isArray(v) ? v[0] : v;
  return typeof one === "string" && one.trim() === "" ? undefined : one;
};

/**
 * page / limit come from user-editable URLs, so bad values fall back instead of failing the page:
 * not a number or < 1 → the default; decimals are floored; too large → clamped to the maximum.
 */
const lenientInt = (fallback: number, max: number) =>
  z.preprocess((v) => {
    const n = Number(firstValue(v));
    return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), max) : fallback;
  }, z.number().int());

/** Unknown category / district values are a 400 naming the bad value (whitelist, never passed through). */
const unknownValue = (label: string) => ({ error: (iss: { input?: unknown }) => `Unknown ${label} "${String(iss.input)}"` });

/**
 * GET /batches: open batches; search, filter, sort and server pagination.
 * Unknown keys (e.g. ?status=cancelled, ?operatorEmail=…) are dropped, so they can never reach the query.
 */
export const publicBatchListQuery = z.object({
  search: z.preprocess(firstValue, z.string().trim().max(80, "Search must be 80 characters or fewer").optional()),
  category: z.preprocess(firstValue, z.enum(CROP_CATEGORIES, unknownValue("category")).optional()),
  district: z.preprocess(firstValue, z.enum(DISTRICTS, unknownValue("district")).optional()),
  sort: z.preprocess(firstValue, z.enum(BATCH_SORTS, { error: `Sort must be one of: ${BATCH_SORTS.join(", ")}` }).default("newest")),
  available: z.preprocess(firstValue, z.enum(["true", "false"], { error: 'available must be "true" or "false"' }).optional()),
  page: lenientInt(1, BATCH_PAGE_MAX),
  limit: lenientInt(BATCH_PAGE_DEFAULT_LIMIT, BATCH_PAGE_MAX_LIMIT),
});
export type PublicBatchListQuery = z.infer<typeof publicBatchListQuery>;

/** PATCH /batches/:id/status. "open" is never a target; which moves are legal is decided by BATCH_TRANSITIONS. */
export const batchStatusBody = z.strictObject({
  status: z.enum(["dispatched", "delivered", "cancelled"], { error: 'Status must be "dispatched", "delivered" or "cancelled"' }),
});

/** GET /batches/mine and GET /admin/batches. */
export const batchStatusQuery = z.object({
  status: z.enum(BATCH_STATUS).optional(),
});

/* ── Create / update ───────────────────────────────────────────────────────── */
const MAX_KG = 1_000_000;
const MAX_BDT = 1_000_000;

const wholeKg = (label: string) =>
  z.number({ error: `${label} must be a number` }).int(`${label} must be a whole number`).min(1, `${label} must be at least 1`).max(MAX_KG);

/** "YYYY-MM-DD" (a calendar day). The "in the future" check runs in the service (Bangladesh time). */
const harvestDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Not a real date");

const editableFields = {
  title: z.string().trim().min(5, "Title must be at least 5 characters").max(120),
  description: z.string().trim().min(10, "Description must be at least 10 characters").max(2000),
  image: z.url({ protocol: /^https?$/, error: "Enter a valid image URL (http or https)" }).max(2048, "This link is too long. Upload the photo instead."),
  district: z.enum(DISTRICTS, { error: "Pick one of the 64 districts" }),
  harvestDate: harvestDay,
  totalKg: wholeKg("Total kg"),
  pricePerKg: z.number({ error: "Price per kg must be a number" }).int("Price must be whole taka").min(1, "Price per kg must be positive").max(MAX_BDT),
  minOrderKg: wholeKg("Minimum order"),
  deliveryCharge: z.number({ error: "Delivery charge must be a number" }).int("Delivery charge must be whole taka").min(0, "Delivery charge cannot be negative").max(MAX_BDT),
};

const minOrderWithinTotal = (b: { minOrderKg?: number; totalKg?: number }) =>
  b.minOrderKg === undefined || b.totalKg === undefined || b.minOrderKg <= b.totalKg;

/**
 * POST /batches. STRICT: availableKg, status, operatorEmail/Name, farmName, cropName and category
 * are all server-derived, so sending any of them is a 400, never silently trusted.
 */
export const createBatchBody = z
  .strictObject({ cropId: objectId("crop id"), ...editableFields })
  .refine(minOrderWithinTotal, { message: "Minimum order cannot be more than the total kg", path: ["minOrderKg"] });

/** PATCH /batches/:id. Any subset of the editable fields; the crop cannot be changed. */
export const updateBatchBody = z
  .strictObject(editableFields)
  .partial()
  .refine((b) => Object.keys(b).length > 0, { message: "Send at least one field to update" })
  .refine(minOrderWithinTotal, { message: "Minimum order cannot be more than the total kg", path: ["minOrderKg"] });

export type CreateBatchInput = z.infer<typeof createBatchBody>;
export type UpdateBatchInput = z.infer<typeof updateBatchBody>;

/** GET /operator/price-hint: prices of similar batches; the batch being edited is left out. */
export const priceHintQuery = z.object({ cropId: objectId("crop id"), excludeBatchId: objectId("batch id").optional() });
