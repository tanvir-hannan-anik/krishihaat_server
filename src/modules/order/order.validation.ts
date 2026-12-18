import { z } from "zod";
import { ORDER_STATUS } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { objectId } from "../../middlewares/objectIdParam.js";
import { BD_PHONE_REGEX } from "../../utils/validators.js";
import { TRAN_ID_PATTERN } from "../../utils/tranId.js";

export const myOrdersQuery = z.object({ status: z.enum(ORDER_STATUS).optional() });

export const tranIdParam = z.object({ tranId: z.string().trim().regex(TRAN_ID_PATTERN, "Invalid transaction id") });

/**
 * POST /orders. STRICT: price, delivery charge, total, buyer name/email, status, paymentStatus and tranId are
 * all decided by the server, so sending any of them is a 400 (never silently trusted).
 * buyerPhone / deliveryDistrict default to the buyer's profile when omitted.
 */
export const createOrderBody = z.strictObject({
  batchId: objectId("batch id"),
  quantityKg: z
    .number({ error: "Quantity must be a number" })
    .int("Quantity must be a whole number of kg")
    .min(1, "Quantity must be at least 1 kg")
    .max(1_000_000),
  buyerPhone: z.string().trim().regex(BD_PHONE_REGEX, "Enter a valid Bangladeshi mobile number").optional(),
  deliveryDistrict: z.enum(DISTRICTS, { error: "Pick one of the 64 districts" }).optional(),
  deliveryAddress: z.string().trim().min(5, "Delivery address must be at least 5 characters").max(300),
});
export type CreateOrderInput = z.infer<typeof createOrderBody>;
