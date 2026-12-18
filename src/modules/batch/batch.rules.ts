import type { BatchStatus, OrderStatus } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { isBeforeHarvestDay } from "../../utils/dates.js";

/** Pure batch rules used by batch.service (create, edit, delete, status change). */

type OperatorLike = { role?: string | null; isVerified?: boolean | null };
type CropLike = { isActive?: boolean | null };

/** Only a verified operator can create a batch, and only from an active crop. */
export function assertCanCreateBatch(operator: OperatorLike, crop: CropLike | null): void {
  if (operator.role !== "operator") throw ApiError.forbidden("Only operators can create batches");
  if (!operator.isVerified) {
    throw new ApiError(
      403,
      "OPERATOR_NOT_VERIFIED",
      "Your account is waiting for admin verification. You can create batches after you are verified.",
    );
  }
  if (!crop) throw ApiError.notFound("Crop not found");
  if (!crop.isActive) throw ApiError.conflict("CROP_INACTIVE", "This crop is inactive and cannot be used for new batches.");
}

/** A new batch must be harvested in the future (after today in Bangladesh). */
export function assertFutureHarvestDate(harvestDate: Date, now: Date = new Date()): void {
  if (!isBeforeHarvestDay(harvestDate, now)) {
    throw ApiError.badRequest("Harvest date must be in the future", [
      { path: "harvestDate", message: "Pick a date after today" },
    ]);
  }
}

/** Operators may only touch their own batches. */
export function assertOwner(batch: { operatorEmail: string }, operatorEmail: string): void {
  if (batch.operatorEmail.toLowerCase() !== operatorEmail.toLowerCase()) {
    throw ApiError.forbidden("You can only manage your own batches");
  }
}

/** Edits are allowed only while the batch is open. */
export function assertEditable(batch: { status: BatchStatus | string }): void {
  if (batch.status !== "open") {
    throw ApiError.conflict("BATCH_NOT_EDITABLE", "Only open batches can be edited.");
  }
}

export const soldKg = (batch: { totalKg: number; availableKg: number }) => batch.totalKg - batch.availableKg;

/** totalKg cannot be set lower than the kg already sold. Returns the new availableKg. */
export function nextAvailableKg(batch: { totalKg: number; availableKg: number }, newTotalKg: number): number {
  const sold = soldKg(batch);
  if (newTotalKg < sold) {
    throw new ApiError(409, "TOTAL_BELOW_SOLD", `Total kg cannot be less than the ${sold} kg already sold`, [
      { path: "totalKg", message: `At least ${sold} kg` },
    ]);
  }
  return newTotalKg - sold;
}

/**
 * Catalogue flags shown on every public batch. A batch is SOLD OUT when less than one minimum order
 * is left (R3: an order is ≥ minOrderKg and ≤ availableKg, so nothing smaller can be bought).
 * It is ORDERABLE only while open, not sold out and before its harvest day (orders close that day).
 * The order service (Segment 8) re-checks all of this on the server; these flags are for display.
 */
export function orderability(
  batch: { status: string; availableKg?: number | null; minOrderKg: number; harvestDate: Date },
  now: Date = new Date(),
) {
  const isSoldOut = (batch.availableKg ?? 0) < batch.minOrderKg;
  return { isSoldOut, isOrderable: batch.status === "open" && !isSoldOut && isBeforeHarvestDay(batch.harvestDate, now) };
}

/**
 * Batch status machine. delivered and cancelled are final.
 * `cascade` says which orders follow the batch, and to what.
 */
export const BATCH_TRANSITIONS: Record<
  BatchStatus,
  Partial<Record<BatchStatus, { from: OrderStatus[]; to: { status: OrderStatus; paymentStatus?: "refund_pending" } }[]>>
> = {
  open: {
    dispatched: [{ from: ["confirmed"], to: { status: "dispatched" } }],
    cancelled: [
      { from: ["confirmed"], to: { status: "cancelled", paymentStatus: "refund_pending" } },
      // Unpaid pending orders are closed too (they were never charged).
      { from: ["pending"], to: { status: "cancelled" } },
    ],
  },
  dispatched: {
    delivered: [{ from: ["dispatched"], to: { status: "delivered" } }],
  },
  delivered: {},
  cancelled: {},
};

export function assertTransition(from: BatchStatus, to: BatchStatus) {
  const cascade = BATCH_TRANSITIONS[from]?.[to];
  if (!cascade) {
    throw ApiError.conflict("INVALID_STATUS_TRANSITION", `A ${from} batch cannot be marked ${to}.`);
  }
  return cascade;
}
