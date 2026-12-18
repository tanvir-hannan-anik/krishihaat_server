import { z } from "zod";
import { ROLES, TRANSACTION_STATUS } from "../../constants/enums.js";

/** GET /admin/users?role=operator&verified=false → operators waiting for verification. */
export const adminUsersQuery = z.object({
  role: z.enum(ROLES).optional(),
  verified: z.enum(["true", "false"], { error: 'verified must be "true" or "false"' }).optional(),
});

/** Strict: only isVerified may be sent; role or anything else is rejected (400). */
export const verifyOperatorBody = z.strictObject({ isVerified: z.boolean() });

export const adminPaymentsQuery = z.object({ status: z.enum(TRANSACTION_STATUS).optional() });
