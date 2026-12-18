import type { RequestHandler } from "express";
import type { OrderStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { PaymentService } from "../payment/payment.service.js";
import { OrderService } from "./order.service.js";
import type { CreateOrderInput } from "./order.validation.js";

export const OrderController = {
  create: (async (req, res) => {
    const result = await OrderService.create(req.dbUser!, req.body as CreateOrderInput);
    sendResponse(res, { statusCode: 201, message: "Order placed. Redirect the buyer to gatewayUrl to pay.", data: result });
  }) satisfies RequestHandler,

  listMine: (async (req, res) => {
    const { status } = req.query as { status?: OrderStatus };
    const orders = await OrderService.listForBuyer(req.user!.email, status);
    sendResponse(res, { message: "Your orders retrieved", data: orders });
  }) satisfies RequestHandler,

  getMineByTranId: (async (req, res) => {
    const order = await OrderService.getOwnByTranId(req.user!.email, String(req.params.tranId));
    sendResponse(res, { message: "Order retrieved", data: order });
  }) satisfies RequestHandler,

  /** Re-check a pending/failed payment with SSLCommerz (missed or unverifiable callback). */
  verifyPayment: (async (req, res) => {
    const tranId = String(req.params.tranId);
    const { outcome } = await PaymentService.reconcile(req.user!.email, tranId);
    const order = await OrderService.getOwnByTranId(req.user!.email, tranId);
    sendResponse(res, { message: `Payment status: ${outcome}`, data: { outcome, order } });
  }) satisfies RequestHandler,
};
