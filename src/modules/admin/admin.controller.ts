import type { RequestHandler } from "express";
import type { BatchStatus, Role, TransactionStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { BatchService } from "../batch/batch.service.js";
import { PaymentService } from "../payment/payment.service.js";
import { AdminService } from "./admin.service.js";

export const AdminController = {
  listUsers: (async (req, res) => {
    const users = await AdminService.listUsers((req.query as { role?: Role }).role);
    sendResponse(res, { message: "Users retrieved", data: users });
  }) satisfies RequestHandler,

  verifyOperator: (async (req, res) => {
    const user = await AdminService.setOperatorVerification(String(req.params.id), req.body.isVerified);
    sendResponse(res, { message: user.isVerified ? "Operator verified" : "Operator unverified", data: user });
  }) satisfies RequestHandler,

  listBatches: (async (req, res) => {
    const batches = await BatchService.listAll((req.query as { status?: BatchStatus }).status);
    sendResponse(res, { message: "Batches retrieved", data: batches });
  }) satisfies RequestHandler,

  listPayments: (async (req, res) => {
    const { payments, totalValidRevenue } = await PaymentService.listAll((req.query as { status?: TransactionStatus }).status);
    sendResponse(res, { message: "Payments retrieved", data: payments, meta: { total: payments.length, totalValidRevenue } });
  }) satisfies RequestHandler,
};
