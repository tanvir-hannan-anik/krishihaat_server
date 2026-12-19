import { z } from "zod";
import { CROP_CATEGORIES } from "../../constants/enums.js";

const httpUrl = z
  .url({ protocol: /^https?$/, error: "Enter a valid image URL (http or https)" })
  .max(2048, "This link is too long. Upload the photo instead.");

const cropFields = {
  name: z.string().trim().min(2, "Crop name must be at least 2 characters").max(80),
  category: z.enum(CROP_CATEGORIES, { error: `Category must be one of: ${CROP_CATEGORIES.join(", ")}` }),
  image: httpUrl,
  season: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
};

/** POST /crops. Strict: unknown keys (e.g. _id, createdAt) are rejected, not silently stored. */
export const createCropBody = z.strictObject(cropFields);

/** PATCH /crops/:id. Any subset; also used to activate / deactivate (`{ isActive }`). */
export const updateCropBody = z
  .strictObject(cropFields)
  .partial()
  .refine((body) => Object.keys(body).length > 0, { message: "Send at least one field to update" });

/** GET /crops (public): active crops only. */
export const publicCropListQuery = z.object({
  category: z.enum(CROP_CATEGORIES).optional(),
});

/** GET /admin/crops: every crop, optionally filtered. */
export const adminCropListQuery = z.object({
  status: z.enum(["active", "inactive"]).optional(),
  category: z.enum(CROP_CATEGORIES).optional(),
});

export type CreateCropInput = z.infer<typeof createCropBody>;
export type UpdateCropInput = z.infer<typeof updateCropBody>;
