import type { Types } from "mongoose";
import { COMMITTED_ORDER_STATUSES, type BatchStatus } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { Order } from "../order/order.model.js";
import { Batch } from "./batch.model.js";

/** Adds the derived soldKg (lean documents skip Mongoose virtuals). */
const withSoldKg = <T extends { totalKg: number; availableKg?: number | null }>(b: T) => ({
  ...b,
  soldKg: b.totalKg - (b.availableKg ?? 0),
});

/** Fields never shown to the public: the operator's email is contact data, not catalogue data. */
const PUBLIC_PROJECTION = "-operatorEmail";

export const BatchService = {
  /** Public catalogue: open batches only, newest first. */
  async listPublic({ page, limit }: { page: number; limit: number }) {
    const filter = { status: "open" as const };
    const [batches, total] = await Promise.all([
      Batch.find(filter)
        .select(PUBLIC_PROJECTION)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Batch.countDocuments(filter),
    ]);
    return { batches: batches.map(withSoldKg), meta: { page, limit, total, totalPages: Math.ceil(total / limit) } };
  },

  async getPublic(id: string) {
    const batch = await Batch.findById(id).select(PUBLIC_PROJECTION).lean();
    if (!batch) throw ApiError.notFound("Batch not found");
    return withSoldKg(batch);
  },

  /** The caller's own batches. The owner comes from the verified token, never from the request. */
  async listByOperator(operatorEmail: string, status?: BatchStatus) {
    const batches = await Batch.find({ operatorEmail, ...(status ? { status } : {}) }).sort({ createdAt: -1 }).lean();
    return batches.map(withSoldKg);
  },

  /** Admin view: every batch, any owner. */
  async listAll(status?: BatchStatus) {
    const batches = await Batch.find(status ? { status } : {}).sort({ createdAt: -1 }).lean();
    return batches.map(withSoldKg);
  },

  /**
   * Ownership check used by requireBatchOwner.
   * Missing → 404. Exists but owned by someone else → 403 (batch ids are public, so 403 reveals nothing new).
   */
  async findOwned(id: string, operatorEmail: string) {
    const batch = await Batch.findById(id).select("operatorEmail status totalKg availableKg title").lean();
    if (!batch) throw ApiError.notFound("Batch not found");
    if (batch.operatorEmail !== operatorEmail) throw ApiError.forbidden("You can only manage your own batches");
    return batch;
  },

  /** Buyer list + summary for one batch the caller owns (ownership already checked by the guard). */
  async ordersForOwnedBatch(batch: { _id: unknown; totalKg: number; availableKg?: number | null }) {
    const orders = await Order.find({ batchId: batch._id as Types.ObjectId, status: { $nin: ["pending", "failed"] } })
      .select("buyerName buyerEmail buyerPhone deliveryDistrict deliveryAddress quantityKg totalAmount status paymentStatus tranId createdAt")
      .sort({ createdAt: -1 })
      .lean();
    const committed = orders.filter((o) => (COMMITTED_ORDER_STATUSES as readonly string[]).includes(o.status ?? ""));
    const kgLeft = batch.availableKg ?? 0;
    return {
      summary: {
        totalOrders: committed.length,
        kgSold: batch.totalKg - kgLeft,
        kgLeft,
        revenue: committed.reduce((sum, o) => sum + (o.totalAmount ?? 0), 0),
      },
      orders,
    };
  },
};
