import type { RequestHandler } from "express";
import type { OrderStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { OrderService } from "./order.service.js";

export const OrderController = {
  listMine: (async (req, res) => {
    const { status } = req.query as { status?: OrderStatus };
    const orders = await OrderService.listForBuyer(req.user!.email, status);
    sendResponse(res, { message: "Your orders retrieved", data: orders });
  }) satisfies RequestHandler,

  getMineByTranId: (async (req, res) => {
    const order = await OrderService.getOwnByTranId(req.user!.email, String(req.params.tranId));
    sendResponse(res, { message: "Order retrieved", data: order });
  }) satisfies RequestHandler,
};
