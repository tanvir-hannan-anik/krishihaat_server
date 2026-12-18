/** Single source of truth for every enum value the assignment defines. */

export const ROLES = ["user", "operator", "admin"] as const;
export type Role = (typeof ROLES)[number];
/** Roles a person may pick for themselves at sign-up. */
export const SELF_ASSIGNABLE_ROLES = ["user", "operator"] as const satisfies readonly Role[];

export const CROP_CATEGORIES = [
  "Fruit",
  "Vegetable",
  "Rice & Grain",
  "Fish",
  "Honey & Dairy",
  "Spice",
] as const;
export type CropCategory = (typeof CROP_CATEGORIES)[number];

export const BATCH_STATUS = ["open", "dispatched", "delivered", "cancelled"] as const;
export type BatchStatus = (typeof BATCH_STATUS)[number];

export const ORDER_STATUS = [
  "pending",
  "confirmed",
  "dispatched",
  "delivered",
  "failed",
  "cancelled",
] as const;
export type OrderStatus = (typeof ORDER_STATUS)[number];

export const PAYMENT_STATUS = ["unpaid", "paid", "refund_pending"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUS)[number];

export const TRANSACTION_STATUS = ["VALID", "FAILED", "CANCELLED"] as const;
export type TransactionStatus = (typeof TRANSACTION_STATUS)[number];

export const CURRENCY = "BDT" as const;

/** Payment gateways an order can be paid through (env PAYMENT_PROVIDER picks the one for new orders). */
export const PAYMENT_GATEWAYS = ["sslcommerz", "stripe"] as const;
export type PaymentGatewayName = (typeof PAYMENT_GATEWAYS)[number];

/** SSLCommerz accepts total_amount from 10.00 to 500000.00 BDT per transaction. */
export const GATEWAY_AMOUNT_LIMITS = { min: 10, max: 500_000 } as const;

/** Order statuses that mean "the buyer has paid and still holds kg in this batch". */
export const COMMITTED_ORDER_STATUSES = [
  "confirmed",
  "dispatched",
  "delivered",
] as const satisfies readonly OrderStatus[];
