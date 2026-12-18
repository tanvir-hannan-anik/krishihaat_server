import type { RequestHandler } from "express";
import type { BatchStatus, Role, TransactionStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { BatchService } from "../batch/batch.service.js";
import { PaymentService } from "../payment/payment.service.js";
import { AdminService } from "./admin.service.js";

export const AdminController = {
  listUsers: (async (req, res) => {
    const users = await AdminService.listUsers(req.query as { role?: Role; verified?: "true" | "false" });
    sendResponse(res, { message: "Users retrieved", data: users, meta: { total: users.length } });
  }) satisfies RequestHandler,

  verifyOperator: (async (req, res) => {
    const user = await AdminService.setOperatorVerification(String(req.params.id), req.body.isVerified);
    sendResponse(res, { message: user.isVerified ? "Operator verified" : "Operator unverified", data: user });
  }) satisfies RequestHandler,

  listBatches: (async (req, res) => {
    const batches = await BatchService.listAll((req.query as { status?: BatchStatus }).status);
    sendResponse(res, { message: "Batches retrieved", data: batches, meta: { total: batches.length } });
  }) satisfies RequestHandler,

  listPayments: (async (req, res) => {
    const [{ payments, totalValidRevenue }, totals] = await Promise.all([
      PaymentService.listAll((req.query as { status?: TransactionStatus }).status),
      AdminService.paymentTotals(),
    ]);
    sendResponse(res, {
      message: "Payments retrieved",
      data: payments,
      meta: {
        total: payments.length,
        totalValidRevenue, // gross: every VALID payment, including money owed back
        revenue: totals.revenue, // net: VALID payments whose order is still paid (ADR-042)
        refundPendingAmount: totals.refundPendingAmount,
        refundPendingOrders: totals.refundPendingOrders,
      },
    });
  }) satisfies RequestHandler,

  stats: (async (_req, res) => {
    const stats = await AdminService.platformStats();
    sendResponse(res, { message: "Platform statistics retrieved", data: stats });
  }) satisfies RequestHandler,
};
