import type { PipelineStage, Types } from "mongoose";
import { CROP_CATEGORIES } from "../../constants/enums.js";
import { BD_TIME_ZONE } from "../../utils/dates.js";
import { Payment } from "./payment.model.js";

/**
 * Sales figures, all computed with aggregation pipelines over the payments collection.
 *
 * Revenue rule (ADR-042): revenue = VALID payments whose order is still PAID. A VALID payment whose order is
 * refund_pending (sold out at payment time, or batch cancelled) is money owed back, so it is reported apart
 * as refundPending and never counted as revenue. FAILED / CANCELLED payments never count.
 */

export type SalesSummary = {
  revenue: number;
  kgSold: number;
  paidOrders: number;
  refundPendingAmount: number;
  refundPendingOrders: number;
  grossValidAmount: number;
};

/** VALID payments → their order (status + kg), optionally proving the batch belongs to `operatorEmail`. */
function validPaymentsWithOrder(match: Record<string, unknown>, operatorEmail?: string): PipelineStage[] {
  return [
    { $match: { status: "VALID", ...match } },
    ...(operatorEmail
      ? ([
          // Ownership is proven on the batch itself, not only on the copied payment.operatorEmail.
          { $lookup: { from: "batches", localField: "batchId", foreignField: "_id", as: "batch", pipeline: [{ $project: { operatorEmail: 1 } }] } },
          { $match: { "batch.operatorEmail": operatorEmail } },
        ] as PipelineStage[])
      : []),
    { $lookup: { from: "orders", localField: "orderId", foreignField: "_id", as: "order", pipeline: [{ $project: { paymentStatus: 1, quantityKg: 1 } }] } },
    { $unwind: "$order" },
  ];
}

async function summarize(match: Record<string, unknown>, operatorEmail?: string): Promise<SalesSummary> {
  const rows = await Payment.aggregate<{ _id: string; amount: number; kg: number; orders: number }>([
    ...validPaymentsWithOrder(match, operatorEmail),
    { $group: { _id: "$order.paymentStatus", amount: { $sum: "$amount" }, kg: { $sum: "$order.quantityKg" }, orders: { $sum: 1 } } },
  ]);
  const by = (k: string) => rows.find((r) => r._id === k);
  return {
    revenue: by("paid")?.amount ?? 0,
    kgSold: by("paid")?.kg ?? 0,
    paidOrders: by("paid")?.orders ?? 0,
    refundPendingAmount: by("refund_pending")?.amount ?? 0,
    refundPendingOrders: by("refund_pending")?.orders ?? 0,
    grossValidAmount: rows.reduce((s, r) => s + r.amount, 0),
  };
}

/** "YYYY-MM" keys of the last `n` calendar months in Bangladesh, oldest first. */
function lastMonths(n: number, now = new Date()): string[] {
  const [y, m] = new Intl.DateTimeFormat("en-CA", { timeZone: BD_TIME_ZONE, year: "numeric", month: "2-digit" })
    .format(now)
    .split("-")
    .map(Number);
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y!, m! - 1 - (n - 1 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
}

export const SalesStats = {
  /** Whole platform (admin). */
  platform: () => summarize({}),

  /** One operator: payments on batches the operator owns (scoped by the verified token's email). */
  forOperator: (operatorEmail: string) => summarize({ operatorEmail }, operatorEmail),

  /** One batch (the caller already proved ownership through requireBatchOwner). */
  forBatch: (batchId: Types.ObjectId) => summarize({ batchId }),

  /** Admin chart: revenue, kg and paid orders per crop category (all 6 categories, zero-filled). */
  async revenueByCategory() {
    const rows = await Payment.aggregate<{ _id: string; revenue: number; kg: number; orders: number }>([
      ...validPaymentsWithOrder({}),
      { $match: { "order.paymentStatus": "paid" } },
      { $lookup: { from: "batches", localField: "batchId", foreignField: "_id", as: "batch", pipeline: [{ $project: { category: 1 } }] } },
      { $unwind: "$batch" },
      { $group: { _id: "$batch.category", revenue: { $sum: "$amount" }, kg: { $sum: "$order.quantityKg" }, orders: { $sum: 1 } } },
    ]);
    return CROP_CATEGORIES.map((category) => {
      const r = rows.find((x) => x._id === category);
      return { category, revenue: r?.revenue ?? 0, kgSold: r?.kg ?? 0, orders: r?.orders ?? 0 };
    });
  },

  /** Admin chart: paid orders and revenue per month (Bangladesh time) for the last `months` months, zero-filled. */
  async ordersPerMonth(months = 12, now = new Date()) {
    const keys = lastMonths(months, now);
    const from = new Date(`${keys[0]}-01T00:00:00+06:00`); // Asia/Dhaka is UTC+6 all year
    const rows = await Payment.aggregate<{ _id: string; revenue: number; kg: number; orders: number }>([
      ...validPaymentsWithOrder({ createdAt: { $gte: from } }),
      { $match: { "order.paymentStatus": "paid" } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m", date: "$createdAt", timezone: BD_TIME_ZONE } },
          revenue: { $sum: "$amount" },
          kg: { $sum: "$order.quantityKg" },
          orders: { $sum: 1 },
        },
      },
    ]);
    return keys.map((month) => {
      const r = rows.find((x) => x._id === month);
      return { month, orders: r?.orders ?? 0, kgSold: r?.kg ?? 0, revenue: r?.revenue ?? 0 };
    });
  },
};
