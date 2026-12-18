import type { TransactionStatus } from "../../constants/enums.js";
import { Payment } from "./payment.model.js";

export const PaymentService = {
  /** The caller's own payment history (buyerEmail from the verified token). */
  async listForBuyer(buyerEmail: string) {
    return Payment.find({ buyerEmail }).sort({ createdAt: -1 }).lean();
  },

  /** Admin: every transaction + the total of VALID payments. */
  async listAll(status?: TransactionStatus) {
    const [payments, revenue] = await Promise.all([
      Payment.find(status ? { status } : {}).sort({ createdAt: -1 }).lean(),
      Payment.aggregate<{ total: number }>([
        { $match: { status: "VALID" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);
    return { payments, totalValidRevenue: revenue[0]?.total ?? 0 };
  },
};
