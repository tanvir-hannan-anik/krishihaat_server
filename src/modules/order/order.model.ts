import { Schema, model, type HydratedDocument, type InferSchemaType } from "mongoose";
import { ORDER_STATUS, PAYMENT_GATEWAYS, PAYMENT_STATUS } from "../../constants/enums.js";
import { DISTRICTS } from "../../constants/districts.js";
import { BD_PHONE_REGEX } from "../../utils/validators.js";
import { wholeNumber } from "../../utils/validators.js";
import { computeTotalAmount } from "./order.rules.js";

/** Collection 4/5: orders. A buyer's pre-order of N kg from one batch; status follows the batch. */
const orderSchema = new Schema(
  {
    batchId: { type: Schema.Types.ObjectId, ref: "Batch", required: true },
    // Snapshot of the batch at order time (history stays correct if the batch changes later).
    batchTitle: { type: String, required: true, trim: true },
    cropName: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
    harvestDate: { type: Date, required: true },
    operatorEmail: { type: String, required: true, lowercase: true, trim: true },
    farmName: { type: String, required: true, trim: true },

    buyerName: { type: String, required: true, trim: true },
    buyerEmail: { type: String, required: true, lowercase: true, trim: true },
    buyerPhone: {
      type: String,
      required: [true, "Phone is required"],
      trim: true,
      match: [BD_PHONE_REGEX, "Enter a valid Bangladeshi mobile number"],
    },
    deliveryAddress: { type: String, required: [true, "Delivery address is required"], trim: true, maxlength: 300 },
    deliveryDistrict: {
      type: String,
      required: [true, "Delivery district is required"],
      enum: { values: DISTRICTS, message: "Unknown district: {VALUE}" },
    },

    quantityKg: { type: Number, required: true, min: [1, "Quantity must be at least 1 kg"], validate: wholeNumber },
    pricePerKg: { type: Number, required: true, min: 1, validate: wholeNumber },
    deliveryCharge: { type: Number, required: true, min: 0, validate: wholeNumber },
    /** Always computed on the server in pre("validate"); a client value is overwritten. */
    totalAmount: { type: Number, min: 0 },

    status: { type: String, enum: ORDER_STATUS, default: "pending" },
    paymentStatus: { type: String, enum: PAYMENT_STATUS, default: "unpaid" },
    tranId: { type: String, required: true, trim: true },
    /** The gateway this order is paid through. Orders from before Stripe have none: they are SSLCommerz. */
    gateway: { type: String, enum: PAYMENT_GATEWAYS, default: "sslcommerz" },
    /** Stripe Checkout Session id (cs_…). The server always re-reads the session from Stripe by this id. */
    gatewaySessionId: { type: String, trim: true },
    /** Demo data written by `npm run seed` (ADR-046). Real orders and SSLCommerz payments are always false. */
    isDemo: { type: Boolean, default: false },
  },
  { collection: "orders", timestamps: true },
);

orderSchema.index({ tranId: 1 }, { unique: true, name: "uniq_order_tran_id" });
orderSchema.index({ buyerEmail: 1, createdAt: -1 }); // My Orders
orderSchema.index({ buyerEmail: 1, status: 1 }); // My Orders status filter, buyer stats
orderSchema.index({ batchId: 1, status: 1 }); // batch buyer list, status cascade, delete guard
orderSchema.index({ operatorEmail: 1, status: 1 }); // operator stats

orderSchema.pre("validate", function () {
  if (this.quantityKg != null && this.pricePerKg != null && this.deliveryCharge != null) {
    this.totalAmount = computeTotalAmount(this.quantityKg, this.pricePerKg, this.deliveryCharge);
  }
});

export type OrderAttrs = InferSchemaType<typeof orderSchema>;
export type OrderDocument = HydratedDocument<OrderAttrs>;
export const Order = model("Order", orderSchema);
