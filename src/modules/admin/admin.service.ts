import { BATCH_STATUS, type BatchStatus, type Role } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { Batch } from "../batch/batch.model.js";
import { SalesStats } from "../payment/payment.stats.js";
import { User } from "../user/user.model.js";

const LIST_FIELDS = "name email image role isVerified phone district farmName createdAt";

export const AdminService = {
  /** Every account, newest first; optional role and verification filters. */
  async listUsers(filters: { role?: Role; verified?: "true" | "false" }) {
    const query: Record<string, unknown> = {};
    if (filters.role) query.role = filters.role;
    // isVerified is absent (= false) on accounts created before the field existed.
    if (filters.verified) query.isVerified = filters.verified === "true" ? true : { $ne: true };
    return User.find(query).select(LIST_FIELDS).sort({ createdAt: -1 }).lean();
  },

  /**
   * The ONE app-owned write to the user collection: an admin verifies or unverifies an operator.
   * Only operator accounts can be targeted; the role itself is never changed here.
   */
  async setOperatorVerification(id: string, isVerified: boolean) {
    const updated = await User.findOneAndUpdate(
      { _id: id, role: "operator" },
      { $set: { isVerified } },
      { returnDocument: "after", runValidators: true },
    )
      .select(LIST_FIELDS)
      .lean();
    if (updated) return updated;
    if (await User.exists({ _id: id })) throw ApiError.badRequest("Only operator accounts can be verified");
    throw ApiError.notFound("User not found");
  },

  /**
   * GET /admin/stats: platform figures + two chart datasets, all from aggregation pipelines.
   * Revenue = VALID payments whose order is still paid (ADR-042); refund-pending money is reported apart.
   */
  async platformStats() {
    const [userRows, batchRows, sales, revenueByCategory, ordersPerMonth] = await Promise.all([
      User.aggregate<{ _id: Role | null; count: number; unverified: number }>([
        { $group: { _id: "$role", count: { $sum: 1 }, unverified: { $sum: { $cond: [{ $eq: ["$isVerified", true] }, 0, 1] } } } },
      ]),
      Batch.aggregate<{ _id: BatchStatus; count: number }>([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
      SalesStats.platform(),
      SalesStats.revenueByCategory(),
      SalesStats.ordersPerMonth(12),
    ]);
    const role = (r: Role) => userRows.find((x) => x._id === r);
    const batchesByStatus = Object.fromEntries(BATCH_STATUS.map((s) => [s, batchRows.find((r) => r._id === s)?.count ?? 0])) as Record<BatchStatus, number>;
    return {
      totalUsers: userRows.reduce((n, r) => n + r.count, 0),
      totalBuyers: (role("user")?.count ?? 0) + (userRows.find((x) => x._id == null)?.count ?? 0),
      totalOperators: role("operator")?.count ?? 0,
      pendingOperators: role("operator")?.unverified ?? 0,
      totalAdmins: role("admin")?.count ?? 0,
      totalBatches: batchRows.reduce((n, r) => n + r.count, 0),
      batchesByStatus,
      totalRevenue: sales.revenue,
      totalKgSold: sales.kgSold,
      paidOrders: sales.paidOrders,
      refundPendingOrders: sales.refundPendingOrders,
      refundPendingAmount: sales.refundPendingAmount,
      charts: { revenueByCategory, ordersPerMonth },
    };
  },

  /** Revenue figures shown with the admin transaction list. */
  paymentTotals: () => SalesStats.platform(),
};
