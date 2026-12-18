import { ApiError } from "../../utils/ApiError.js";
import { isBeforeHarvestDay } from "../../utils/dates.js";
import { GATEWAY_AMOUNT_LIMITS, type BatchStatus } from "../../constants/enums.js";

/**
 * Pure order rules. Services call these, and they are covered by docs/DATABASE.md.
 * They never read the client's total: the server prices every order.
 */

/** totalAmount = quantityKg × pricePerKg + deliveryCharge (whole BDT). */
export function computeTotalAmount(quantityKg: number, pricePerKg: number, deliveryCharge: number): number {
  return quantityKg * pricePerKg + deliveryCharge;
}

type OrderableBatch = {
  status: BatchStatus | string;
  harvestDate: Date;
  availableKg: number;
  minOrderKg: number;
};

/** A buyer can order only from an OPEN batch, before its harvest day, that still has kg left. */
export function assertBatchOrderable(batch: OrderableBatch, now: Date = new Date()): void {
  if (batch.status !== "open") {
    throw ApiError.conflict("BATCH_NOT_ORDERABLE", "This batch is no longer taking orders.");
  }
  if (!isBeforeHarvestDay(batch.harvestDate, now)) {
    throw ApiError.conflict("BATCH_NOT_ORDERABLE", "Orders for this batch closed on its harvest date.");
  }
  if (batch.availableKg < batch.minOrderKg) {
    // Less than one minimum order left = sold out (same rule as the catalogue's isSoldOut, ADR-034).
    throw ApiError.conflict("BATCH_NOT_ORDERABLE", "This batch is sold out.");
  }
}

/** quantityKg must be a whole number, ≥ minOrderKg and ≤ availableKg. */
export function assertValidQuantity(batch: OrderableBatch, quantityKg: number): void {
  if (!Number.isInteger(quantityKg) || quantityKg <= 0) {
    throw ApiError.badRequest("Quantity must be a whole number of kg", [
      { path: "quantityKg", message: "Enter a whole number of kg" },
    ]);
  }
  if (quantityKg < batch.minOrderKg) {
    throw ApiError.badRequest(`The minimum order is ${batch.minOrderKg} kg`, [
      { path: "quantityKg", message: `At least ${batch.minOrderKg} kg` },
    ]);
  }
  if (quantityKg > batch.availableKg) {
    throw new ApiError(409, "INSUFFICIENT_STOCK", `Only ${batch.availableKg} kg left in this batch`, [
      { path: "quantityKg", message: `At most ${batch.availableKg} kg` },
    ]);
  }
}

/** SSLCommerz only accepts 10–500,000 BDT per transaction. */
export function assertPayableAmount(totalAmount: number): void {
  const { min, max } = GATEWAY_AMOUNT_LIMITS;
  if (totalAmount < min || totalAmount > max) {
    throw new ApiError(
      400,
      "AMOUNT_OUT_OF_RANGE",
      totalAmount < min
        ? `The order total must be at least ৳${min} to pay online. Add more kg.`
        : `The order total cannot exceed ৳${max.toLocaleString("en-US")} in one payment. Order fewer kg.`,
      [{ path: "quantityKg", message: `Total ৳${totalAmount} is outside ৳${min}–৳${max}` }],
    );
  }
}
