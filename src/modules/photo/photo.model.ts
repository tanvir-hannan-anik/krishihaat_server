import { Schema, model, type InferSchemaType } from "mongoose";
import { PHOTO_TYPES } from "./photo.rules.js";

/**
 * Collection 6: photos (ADR-055). Uploaded batch, crop and profile photos, stored as bytes.
 * Other collections keep only the photo's URL (GET /api/photos/:id), exactly like a pasted link.
 * A photo never changes after upload, so it can be cached forever.
 */
const photoSchema = new Schema(
  {
    data: { type: Buffer, required: true },
    contentType: { type: String, required: true, enum: PHOTO_TYPES },
    size: { type: Number, required: true, min: 1 },
    ownerId: { type: String, required: true },
  },
  { collection: "photos", timestamps: { createdAt: true, updatedAt: false } },
);

// Per-account storage cap.
photoSchema.index({ ownerId: 1 });

export type PhotoAttrs = InferSchemaType<typeof photoSchema>;
export const Photo = model("Photo", photoSchema);
