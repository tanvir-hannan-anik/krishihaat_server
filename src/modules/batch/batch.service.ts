import type { Types } from "mongoose";
import { COMMITTED_ORDER_STATUSES, type BatchStatus } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { toHarvestDate } from "../../utils/dates.js";
import { escapeRegex } from "../../utils/escapeRegex.js";
import { Crop } from "../crop/crop.model.js";
import { Order } from "../order/order.model.js";
import { Batch } from "./batch.model.js";
import {
  assertCanCreateBatch,
  assertEditable,
  assertFutureHarvestDate,
  nextAvailableKg,
  orderability,
} from "./batch.rules.js";
import type { BatchSort, CreateBatchInput, PublicBatchListQuery, UpdateBatchInput } from "./batch.validation.js";

/** The trusted operator, as re-read from the database by the role middleware. */
type Operator = { name: string; email: string; role: string; isVerified: boolean; farmName?: string | null };

/** Adds the derived soldKg (lean documents skip Mongoose virtuals). */
const withSoldKg = <T extends { totalKg: number; availableKg?: number | null }>(b: T) => ({
  ...b,
  soldKg: b.totalKg - (b.availableKg ?? 0),
});

type PublicBatchDoc = { totalKg: number; availableKg?: number | null; minOrderKg: number; status: string; harvestDate: Date };
/** Public shape: soldKg plus the display flags isSoldOut / isOrderable. */
const toPublic = <T extends PublicBatchDoc>(b: T, now: Date) => ({ ...withSoldKg(b), ...orderability(b, now) });

/** Fields never shown to the public: the operator's email is contact data, not catalogue data. */
const PUBLIC_PROJECTION = "-operatorEmail";

/** Every sort ends with _id so paging is stable when values tie. */
const SORTS: Record<BatchSort, Record<string, 1 | -1>> = {
  newest: { createdAt: -1, _id: -1 },
  "price-asc": { pricePerKg: 1, _id: 1 },
  "price-desc": { pricePerKg: -1, _id: -1 },
  "harvest-asc": { harvestDate: 1, _id: 1 },
};

/** Values written through an aggregation-pipeline update must be literals, never "$field" paths. */
const literal = (value: unknown) => ({ $literal: value });

export const BatchService = {
  /**
   * Public catalogue (Challenges 1 + 3): open batches only, with search, filters, sort and paging done in
   * MongoDB. Every filter value is whitelisted or regex-escaped by the validator, and the sort spec comes
   * from the fixed SORTS map, so no client string becomes a field name or operator.
   *
   * Query count: the page is read first; countDocuments runs only when the page is full or empty past
   * page 1, because otherwise the total is simply skip + rows (a short page is the last page).
   */
  async listPublic(q: PublicBatchListQuery) {
    const filter: Record<string, unknown> = { status: "open" };
    if (q.category) filter.category = q.category;
    if (q.district) filter.district = q.district;
    // "Available now" uses the same rule as isSoldOut: at least one minimum order left.
    if (q.available === "true") filter.$expr = { $gte: ["$availableKg", "$minOrderKg"] };
    if (q.search) {
      const rx = new RegExp(escapeRegex(q.search), "i");
      filter.$or = [{ title: rx }, { cropName: rx }];
    }

    const skip = (q.page - 1) * q.limit;
    const rows = await Batch.find(filter).select(PUBLIC_PROJECTION).sort(SORTS[q.sort]).skip(skip).limit(q.limit).lean();
    const isLastPage = rows.length > 0 && rows.length < q.limit;
    const total = isLastPage || (q.page === 1 && rows.length === 0) ? skip + rows.length : await Batch.countDocuments(filter);
    const totalPages = Math.ceil(total / q.limit);

    const now = new Date();
    return {
      batches: rows.map((b) => toPublic(b, now)),
      total,
      page: q.page,
      limit: q.limit,
      totalPages,
      hasPrevPage: q.page > 1 && total > 0,
      hasNextPage: q.page < totalPages,
      /** The query as the server understood it (after defaults and clean-up), so the UI can echo it. */
      query: { search: q.search ?? "", category: q.category ?? null, district: q.district ?? null, sort: q.sort, available: q.available === "true" },
    };
  },

  async getPublic(id: string) {
    const batch = await Batch.findById(id).select(PUBLIC_PROJECTION).lean();
    if (!batch) throw ApiError.notFound("Batch not found");
    return toPublic(batch, new Date());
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
   * Create. Crop data (name, category) comes from the crop document and operator data (name, email,
   * farm) from the database user; availableKg = totalKg and status = open are set by the model.
   */
  async create(operator: Operator, input: CreateBatchInput) {
    const crop = await Crop.findById(input.cropId).select("name category isActive").lean();
    assertCanCreateBatch(operator, crop);
    const harvestDate = toHarvestDate(input.harvestDate);
    assertFutureHarvestDate(harvestDate);
    if (!operator.farmName) {
      throw ApiError.badRequest("Add your farm or group name to your profile before creating a batch", [
        { path: "farmName", message: "Required for operators" },
      ]);
    }

    const { cropId, ...fields } = input;
    const batch = await Batch.create({
      ...fields,
      harvestDate,
      cropId,
      cropName: crop!.name,
      category: crop!.category,
      operatorName: operator.name,
      operatorEmail: operator.email,
      farmName: operator.farmName,
    });
    return withSoldKg(batch.toObject());
  },

  /**
   * Update an OWN, OPEN batch in ONE atomic conditional write, so it cannot race the payment
   * settlement's stock decrement:
   *  - the filter re-checks owner + status "open" + totalKg ≥ kg already sold + minOrderKg ≤ totalKg;
   *  - availableKg is recomputed in the database as newTotal − (totalKg − availableKg).
   * If the write matches nothing, the batch is re-read to report the precise reason.
   */
  async update(id: string, operatorEmail: string, input: UpdateBatchInput) {
    const { totalKg, harvestDate: day, ...rest } = input;
    const harvestDate = day ? toHarvestDate(day) : undefined;
    if (harvestDate) assertFutureHarvestDate(harvestDate);

    const sold = { $subtract: ["$totalKg", "$availableKg"] };
    const effectiveTotal = totalKg !== undefined ? literal(totalKg) : "$totalKg";
    const effectiveMin = rest.minOrderKg !== undefined ? literal(rest.minOrderKg) : "$minOrderKg";

    const set: Record<string, unknown> = { updatedAt: "$$NOW" };
    for (const [key, value] of Object.entries(rest)) set[key] = literal(value);
    if (harvestDate) set.harvestDate = literal(harvestDate);
    if (totalKg !== undefined) {
      set.totalKg = literal(totalKg);
      set.availableKg = { $subtract: [literal(totalKg), sold] };
    }

    const updated = await Batch.findOneAndUpdate(
      {
        _id: id,
        operatorEmail,
        status: "open",
        $expr: { $and: [{ $gte: [effectiveTotal, sold] }, { $lte: [effectiveMin, effectiveTotal] }] },
      },
      [{ $set: set }],
      { returnDocument: "after", updatePipeline: true },
    ).lean();
    if (updated) return withSoldKg(updated);

    // Nothing matched: explain why (each helper throws the right ApiError).
    const current = await Batch.findOne({ _id: id, operatorEmail }).lean();
    if (!current) throw ApiError.notFound("Batch not found");
    assertEditable(current);
    const newTotal = totalKg ?? current.totalKg;
    nextAvailableKg({ totalKg: current.totalKg, availableKg: current.availableKg ?? 0 }, newTotal);
    if ((rest.minOrderKg ?? current.minOrderKg) > newTotal) {
      throw ApiError.badRequest("Minimum order cannot be more than the total kg", [
        { path: "minOrderKg", message: `At most ${newTotal} kg` },
      ]);
    }
    throw ApiError.conflict("BATCH_NOT_EDITABLE", "This batch changed while you were editing. Please reload and try again.");
  },

  /**
   * Delete an own batch. The model's delete hook refuses (409 BATCH_HAS_ORDERS) while any
   * confirmed / dispatched / delivered order references it.
   */
  async remove(id: string, operatorEmail: string) {
    const deleted = await Batch.findOneAndDelete({ _id: id, operatorEmail }).lean();
    if (!deleted) throw ApiError.notFound("Batch not found");
    return deleted;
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
