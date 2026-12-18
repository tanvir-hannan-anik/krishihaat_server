import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { CURRENCY, PAYMENT_GATEWAYS, TRANSACTION_STATUS } from "../../constants/enums.js";

/** Collection 5/5: payments. Every gateway transaction attempt (VALID, FAILED or CANCELLED). */
const paymentSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true },
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
    tranId: { type: String, required: true, trim: true },
    gateway: { type: String, enum: PAYMENT_GATEWAYS, default: "sslcommerz" },
    /** SSLCommerz val_id or Stripe PaymentIntent id; present on VALID payments only. */
    valId: {
      type: String,
      trim: true,
      required: [
        function (this: { status?: string }) {
          return this.status === "VALID";
        },
        "valId is required for a VALID payment",
      ],
    },
    amount: { type: Number, required: true, min: 0 },
    currency: { type: String, enum: [CURRENCY], default: CURRENCY },
    status: { type: String, enum: TRANSACTION_STATUS, required: true },
    cardType: { type: String, trim: true, default: "" },
    // What SSLCommerz reported (from the Validation API for VALID; from the callback/query otherwise).
    bankTranId: { type: String, trim: true, default: "" },
    cardIssuer: { type: String, trim: true, default: "" },
    /** SSLCommerz's own status word: VALID, VALIDATED, FAILED, CANCELLED, EXPIRED, INVALID_TRANSACTION… */
    gatewayStatus: { type: String, trim: true, default: "" },
    gatewayTranDate: { type: String, trim: true, default: "" },
    riskLevel: { type: String, trim: true, default: "" },
    /** Why a FAILED / CANCELLED record was written (gateway error text or our validation reason). */
    reason: { type: String, trim: true, maxlength: 300, default: "" },
    // Copied for history and analytics.
    buyerEmail: { type: String, required: true, lowercase: true, trim: true },
    operatorEmail: { type: String, required: true, lowercase: true, trim: true },
    cropName: { type: String, required: true, trim: true },
    /** Demo data written by `npm run seed` (ADR-046). Real orders and SSLCommerz payments are always false. */
    isDemo: { type: Boolean, default: false },
  },
  { collection: "payments", timestamps: true },
);

/**
 * Idempotency guard: at most ONE VALID payment per transaction id, so a repeated
 * SSLCommerz success callback can never settle (and reduce stock) twice.
 * Failed/cancelled attempts are not restricted.
 */
paymentSchema.index(
  { tranId: 1 },
  { unique: true, partialFilterExpression: { status: "VALID" }, name: "uniq_valid_payment_per_tran" },
);
paymentSchema.index({ orderId: 1, createdAt: -1 });
paymentSchema.index({ buyerEmail: 1, createdAt: -1 }); // buyer payment history
paymentSchema.index({ operatorEmail: 1, status: 1 }); // operator revenue aggregation
paymentSchema.index({ status: 1, createdAt: -1 }); // admin transactions + revenue

export type PaymentAttrs = InferSchemaType<typeof paymentSchema>;
export type PaymentDocument = HydratedDocument<PaymentAttrs>;
export const Payment = model("Payment", paymentSchema);
