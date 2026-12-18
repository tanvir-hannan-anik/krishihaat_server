import type { OrderStatus } from "../../constants/enums.js";
import type { District } from "../../constants/districts.js";
import { GatewayError, sslcommerz } from "../../lib/sslcommerz.js";
import { ApiError } from "../../utils/ApiError.js";
import { generateTranId } from "../../utils/tranId.js";
import { Batch } from "../batch/batch.model.js";
import { Order } from "./order.model.js";
import { assertBatchOrderable, assertPayableAmount, assertValidQuantity, computeTotalAmount } from "./order.rules.js";
import type { CreateOrderInput } from "./order.validation.js";

/** The trusted buyer, as re-read from the database by verifyUser. */
type Buyer = { name: string; email: string; phone?: string | null; district?: string | null };

export const OrderService = {
  /**
   * Place a pre-order and open an SSLCommerz session.
   * Server-decided: price, delivery charge and total (from the batch), buyer name/email (from the DB user),
   * tranId, status "pending", paymentStatus "unpaid". Stock is NOT reserved here: it is taken atomically
   * when the payment is validated (Challenge 4), so this check can be optimistic.
   */
  async create(buyer: Buyer, input: CreateOrderInput) {
    if (!sslcommerz.isConfigured()) {
      throw new ApiError(503, "PAYMENT_NOT_CONFIGURED", "Online payment is not set up yet, so orders cannot be placed right now.");
    }

    const batch = await Batch.findById(input.batchId).lean();
    if (!batch) throw ApiError.notFound("Batch not found");
    const stock = { ...batch, availableKg: batch.availableKg ?? 0 };
    assertBatchOrderable(stock);
    assertValidQuantity(stock, input.quantityKg);
    const totalAmount = computeTotalAmount(input.quantityKg, batch.pricePerKg, batch.deliveryCharge);
    assertPayableAmount(totalAmount);

    const buyerPhone = input.buyerPhone ?? buyer.phone ?? undefined;
    const deliveryDistrict = (input.deliveryDistrict ?? buyer.district ?? undefined) as District | undefined;
    const missing = [
      ...(buyerPhone ? [] : [{ path: "buyerPhone", message: "Add a phone number" }]),
      ...(deliveryDistrict ? [] : [{ path: "deliveryDistrict", message: "Pick your district" }]),
    ];
    if (missing.length) throw ApiError.badRequest("Add your phone number and district to place an order", missing);

    const order = await Order.create({
      batchId: batch._id,
      batchTitle: batch.title,
      cropName: batch.cropName,
      image: batch.image,
      harvestDate: batch.harvestDate,
      operatorEmail: batch.operatorEmail,
      farmName: batch.farmName,
      buyerName: buyer.name,
      buyerEmail: buyer.email,
      buyerPhone,
      deliveryAddress: input.deliveryAddress,
      deliveryDistrict,
      quantityKg: input.quantityKg,
      pricePerKg: batch.pricePerKg,
      deliveryCharge: batch.deliveryCharge,
      tranId: generateTranId(),
      // totalAmount is computed by the model; status pending / paymentStatus unpaid are defaults.
    });

    try {
      const { gatewayUrl } = await sslcommerz.initSession({
        tranId: order.tranId,
        totalAmount: order.totalAmount!,
        productName: `${batch.cropName} (${input.quantityKg} kg)`,
        productCategory: batch.category,
        customer: { name: buyer.name, email: buyer.email, phone: buyerPhone!, address: input.deliveryAddress, city: deliveryDistrict! },
        valueA: String(order._id),
      });
      return { orderId: String(order._id), tranId: order.tranId, totalAmount: order.totalAmount!, gatewayUrl, order: order.toObject() };
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      // No session was opened, so nothing can be paid: close the order instead of leaving it pending.
      await Order.updateOne({ _id: order._id, status: "pending" }, { $set: { status: "failed" } });
      console.warn(`[payment] session init failed for ${order.tranId}: ${err.message}`);
      throw new ApiError(502, "PAYMENT_GATEWAY_ERROR", "Could not start the payment with SSLCommerz. You were not charged; please try again.");
    }
  },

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
