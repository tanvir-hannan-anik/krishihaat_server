/**
 * KrishiHaat's extra fields on the BetterAuth `user` collection.
 *
 * BetterAuth OWNS the `user` collection (it inserts users and manages
 * name/email/emailVerified/image/createdAt/updatedAt). These definitions are passed to
 * `betterAuth({ user: { additionalFields: USER_ADDITIONAL_FIELDS } })` in lib/auth.ts,
 * and the Mongoose User model mirrors the same fields so both agree on one collection.
 *
 * `input` controls whether the client may send the field through BetterAuth's endpoints:
 *  - role: input true, but sanitised by the user.create.before hook (only user|operator, and
 *          operator only from the email sign-up form) and stripped by user.update.before.
 *  - isVerified: never client-writable; only the admin service changes it.
 */
export const USER_ADDITIONAL_FIELDS = {
  role: {
    type: ["user", "operator", "admin"] as ["user", "operator", "admin"],
    required: false,
    defaultValue: "user",
    input: true,
  },
  phone: { type: "string" as const, required: false, input: true },
  district: { type: "string" as const, required: false, input: true },
  address: { type: "string" as const, required: false, input: true },
  farmName: { type: "string" as const, required: false, input: true },
  isVerified: { type: "boolean" as const, required: false, defaultValue: false, input: false },
};

/** BetterAuth's collection name for users. Treated as the assignment's "users" collection. */
export const USER_COLLECTION = "user";
