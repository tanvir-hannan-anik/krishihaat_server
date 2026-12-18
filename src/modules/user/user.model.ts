import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { ROLES } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { USER_COLLECTION } from "./user.constants.js";

/**
 * Collection 1/5: users.
 *
 * Maps BetterAuth's `user` collection; there is no second user collection.
 * Ownership rules:
 *  - BetterAuth creates users and updates profile fields (via sign-up / update-user).
 *  - This model is used for reads (role checks, admin lists, aggregations) and for the ONE
 *    app-owned write: the admin setting `isVerified`.
 *  - The unique index on `email` is created and owned by the BetterAuth MongoDB adapter, so it
 *    is deliberately NOT declared here (declaring it too would create a conflicting index).
 */
const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String, default: null },
    role: { type: String, enum: ROLES, default: "user" },
    phone: { type: String, trim: true },
    district: { type: String, enum: [...DISTRICTS, null] },
    address: { type: String, trim: true, maxlength: 300 },
    farmName: { type: String, trim: true, maxlength: 120 },
    isVerified: { type: Boolean, default: false },
  },
  {
    collection: USER_COLLECTION,
    timestamps: true, // BetterAuth also maintains createdAt / updatedAt
    versionKey: false, // BetterAuth documents have no __v
  },
);

// Admin "Manage users" filters by role; the overview counts operators awaiting verification.
userSchema.index({ role: 1, createdAt: -1 });
userSchema.index({ role: 1, isVerified: 1 });

export type UserAttrs = InferSchemaType<typeof userSchema>;
export type UserDocument = HydratedDocument<UserAttrs>;
export const User = model("User", userSchema);
