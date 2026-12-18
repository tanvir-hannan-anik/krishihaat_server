import { Schema, model, type HydratedDocument, type InferSchemaType, type Query } from "mongoose";
import { BATCH_STATUS, COMMITTED_ORDER_STATUSES, CROP_CATEGORIES } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { ApiError } from "../../utils/ApiError.js";
import { httpUrl, wholeNumber } from "../../utils/validators.js";

/** Collection 3/5: batches. One upcoming harvest of one crop, owned by one operator. */
const batchSchema = new Schema(
  {
    cropId: { type: Schema.Types.ObjectId, ref: "Crop", required: [true, "Crop is required"] },
    cropName: { type: String, required: true, trim: true },
    category: { type: String, required: true, enum: CROP_CATEGORIES },

    title: { type: String, required: [true, "Title is required"], trim: true, minlength: 5, maxlength: 120 },
    description: { type: String, required: [true, "Description is required"], trim: true, maxlength: 2000 },
    image: { type: String, required: [true, "Image is required"], trim: true, validate: httpUrl },
    district: {
      type: String,
      required: [true, "District is required"],
      enum: { values: DISTRICTS, message: "Unknown district: {VALUE}" },
    },
    /** Calendar day stored as UTC midnight (see utils/dates.ts). Orders close on this day. */
    harvestDate: { type: Date, required: [true, "Harvest date is required"] },

    totalKg: { type: Number, required: true, min: [1, "Total kg must be at least 1"], validate: wholeNumber },
    /** Starts equal to totalKg; decreases ONLY through the atomic update after a validated payment. */
    availableKg: { type: Number, min: [0, "Available kg cannot be negative"], validate: wholeNumber },
    pricePerKg: { type: Number, required: true, min: [1, "Price per kg must be positive"], validate: wholeNumber },
    minOrderKg: { type: Number, required: true, min: [1, "Minimum order must be at least 1 kg"], validate: wholeNumber },
    deliveryCharge: { type: Number, required: true, min: [0, "Delivery charge cannot be negative"], validate: wholeNumber },

    status: { type: String, enum: BATCH_STATUS, default: "open" },

    operatorName: { type: String, required: true, trim: true },
    operatorEmail: { type: String, required: true, lowercase: true, trim: true },
    farmName: { type: String, required: true, trim: true },
  },
  { collection: "batches", timestamps: true },
);

// Public listing (Challenges 1 and 3). Equality → Sort order, measured with explain() (docs/DATABASE.md §4):
// each sort key ends with _id because the service sorts on { key, _id } for stable paging; without it every
// page was a blocking in-memory SORT over all open batches. Descending sorts walk these indexes backwards.
batchSchema.index({ status: 1, createdAt: -1, _id: -1 });
batchSchema.index({ status: 1, pricePerKg: 1, _id: 1 });
batchSchema.index({ status: 1, harvestDate: 1, _id: 1 });
// category has only 6 values (each ~1/6 of the catalogue), so it gets its own sort-ordered indexes.
batchSchema.index({ status: 1, category: 1, createdAt: -1, _id: -1 });
batchSchema.index({ status: 1, category: 1, pricePerKg: 1, _id: 1 });
batchSchema.index({ status: 1, category: 1, harvestDate: 1, _id: 1 });
// district is selective (64 values): an equality scan plus a small top-k sort is enough.
batchSchema.index({ status: 1, district: 1, category: 1 });
// Operator dashboard, crop-in-use check.
batchSchema.index({ operatorEmail: 1, createdAt: -1 });
batchSchema.index({ cropId: 1 });

batchSchema.pre("validate", function () {
  // Rule: a new batch starts with availableKg = totalKg, whatever the client sent.
  if (this.isNew) this.availableKg = this.totalKg;

  if (this.availableKg != null && this.totalKg != null && this.availableKg > this.totalKg) {
    this.invalidate("availableKg", "Available kg cannot exceed total kg");
  }
  if (this.minOrderKg != null && this.totalKg != null && this.minOrderKg > this.totalKg) {
    this.invalidate("minOrderKg", "Minimum order cannot be more than the total kg");
  }
});

/**
 * Integrity rule: a batch that took money cannot be deleted. That is any paid
 * (confirmed / dispatched / delivered) order, and any refund_pending order (sold out at
 * settlement, or the batch was cancelled): the refund is still owed and needs its batch.
 */
async function blockDeleteWithOrders(this: Query<unknown, unknown>) {
  const ids = await this.model.find(this.getFilter()).distinct("_id");
  if (!ids.length) return;
  const hasOrders = await this.model.db
    .model("Order")
    .exists({
      batchId: { $in: ids },
      $or: [{ status: { $in: COMMITTED_ORDER_STATUSES } }, { paymentStatus: "refund_pending" }],
    });
  if (hasOrders) {
    throw ApiError.conflict("BATCH_HAS_ORDERS", "This batch has paid or refund-pending orders and cannot be deleted.");
  }
}
batchSchema.pre(["deleteOne", "deleteMany", "findOneAndDelete"], { query: true, document: false }, blockDeleteWithOrders);

batchSchema.virtual("soldKg").get(function () {
  return (this.totalKg ?? 0) - (this.availableKg ?? 0);
});
batchSchema.virtual("isSoldOut").get(function () {
  // Less than one minimum order left (ADR-034); matches the public catalogue flag.
  return (this.availableKg ?? 0) < (this.minOrderKg ?? 1);
});
batchSchema.set("toJSON", { virtuals: true });
batchSchema.set("toObject", { virtuals: true });

export type BatchAttrs = InferSchemaType<typeof batchSchema>;
export type BatchDocument = HydratedDocument<BatchAttrs>;
export const Batch = model("Batch", batchSchema);
