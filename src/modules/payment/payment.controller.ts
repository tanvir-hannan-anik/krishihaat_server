import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse.js";
import { PaymentService } from "./payment.service.js";

export const PaymentController = {
  listMine: (async (req, res) => {
    const payments = await PaymentService.listForBuyer(req.user!.email);
    sendResponse(res, { message: "Your payments retrieved", data: payments });
  }) satisfies RequestHandler,
};
