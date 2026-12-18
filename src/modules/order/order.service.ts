import type { OrderStatus } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { Order } from "./order.model.js";

export const OrderService = {
  /** Only the caller's orders: buyerEmail comes from the verified token, never the URL or body. */
  async listForBuyer(buyerEmail: string, status?: OrderStatus) {
    return Order.find({ buyerEmail, ...(status ? { status } : {}) }).sort({ createdAt: -1 }).lean();
  },

  /** Someone else's tranId answers 404, exactly like a non-existent one (no existence leak). */
  async getOwnByTranId(buyerEmail: string, tranId: string) {
    const order = await Order.findOne({ tranId, buyerEmail }).lean();
    if (!order) throw ApiError.notFound("Order not found");
    return order;
  },
};
