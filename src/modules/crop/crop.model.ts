import { Schema, model, type HydratedDocument, type InferSchemaType, type Query } from "mongoose";
import { CROP_CATEGORIES } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { httpUrl } from "../../utils/validators.js";

/** Collection 2/5: crops. Admin-managed master list that batches are created from. */
const cropSchema = new Schema(
  {
    name: { type: String, required: [true, "Crop name is required"], trim: true, maxlength: 80 },
    category: {
      type: String,
      required: [true, "Category is required"],
      enum: { values: CROP_CATEGORIES, message: "Unknown category: {VALUE}" },
    },
    image: { type: String, required: [true, "Image is required"], trim: true, validate: httpUrl },
    season: { type: String, trim: true, maxlength: 60, default: "" },
    description: { type: String, trim: true, maxlength: 500, default: "" },
    isActive: { type: Boolean, default: true },
  },
  { collection: "crops", timestamps: true },
);

// Unique, case-insensitive ("Himsagar Mango" == "himsagar mango").
cropSchema.index(
  { name: 1 },
  { unique: true, collation: { locale: "en", strength: 2 }, name: "uniq_crop_name_ci" },
);
cropSchema.index({ isActive: 1, category: 1 });

/**
 * Integrity rule: a crop used by any batch cannot be deleted (the admin deactivates it instead).
 * Enforced at the model layer so no code path can bypass it.
 */
async function blockDeleteWhenUsed(this: Query<unknown, unknown>) {
  const ids = await this.model.find(this.getFilter()).distinct("_id");
  if (!ids.length) return;
  const used = await this.model.db.model("Batch").exists({ cropId: { $in: ids } });
  if (used) {
    throw ApiError.conflict(
      "CROP_IN_USE",
      "This crop is used by one or more batches and cannot be deleted. Deactivate it instead.",
    );
  }
}
cropSchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], { query: true, document: false }, blockDeleteWhenUsed);

export type CropAttrs = InferSchemaType<typeof cropSchema>;
export type CropDocument = HydratedDocument<CropAttrs>;
export const Crop = model("Crop", cropSchema);
