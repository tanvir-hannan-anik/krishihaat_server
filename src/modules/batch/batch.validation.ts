import { z } from "zod";
import { BATCH_STATUS, CROP_CATEGORIES } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { objectId } from "../../middlewares/objectIdParam.js";

/* ── Public listing (Challenges 1 + 3) ─────────────────────────────────────── */
export const BATCH_SORTS = ["newest", "price-asc", "price-desc", "harvest-asc"] as const;
export type BatchSort = (typeof BATCH_SORTS)[number];

/** GET /batches: open batches; search, filter, sort and server pagination. */
export const publicBatchListQuery = z.object({
  search: z.string().trim().max(80).optional().transform((v) => v || undefined),
  category: z.enum(CROP_CATEGORIES).optional(),
  district: z.enum(DISTRICTS).optional(),
  sort: z.enum(BATCH_SORTS).default("newest"),
  available: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(9),
});
export type PublicBatchListQuery = z.infer<typeof publicBatchListQuery>;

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
  image: z.url({ protocol: /^https?$/, error: "Enter a valid image URL (http or https)" }).max(500),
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
