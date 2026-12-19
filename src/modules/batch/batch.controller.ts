import type { RequestHandler } from "express";
import type { BatchStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { BatchService } from "./batch.service.js";
import type { PublicBatchListQuery } from "./batch.validation.js";

export const BatchController = {
  priceHint: (async (req, res) => {
    const { cropId, excludeBatchId } = req.query as { cropId: string; excludeBatchId?: string };
    sendResponse(res, { message: "Price comparison", data: await BatchService.priceHint(cropId, excludeBatchId) });
  }) satisfies RequestHandler,

  listPublic: (async (req, res) => {
    const result = await BatchService.listPublic(req.query as unknown as PublicBatchListQuery);
    const message =
      result.total === 0
        ? "No harvest batches match your search. Try fewer filters or a different keyword."
        : result.batches.length === 0
          ? `Page ${result.page} is past the last page (${result.totalPages}).`
          : `Showing ${result.batches.length} of ${result.total} batches`;
    sendResponse(res, { message, data: result });
  }) satisfies RequestHandler,

  getPublic: (async (req, res) => {
    const batch = await BatchService.getPublic(String(req.params.id));
    sendResponse(res, { message: "Batch retrieved", data: batch });
  }) satisfies RequestHandler,

  listMine: (async (req, res) => {
    const { status } = req.query as { status?: BatchStatus };
    const batches = await BatchService.listByOperator(req.user!.email, status);
    sendResponse(res, { message: "Your batches retrieved", data: batches });
  }) satisfies RequestHandler,

  create: (async (req, res) => {
    const batch = await BatchService.create(req.dbUser!, req.body);
    sendResponse(res, { statusCode: 201, message: "Batch created", data: batch });
  }) satisfies RequestHandler,

  update: (async (req, res) => {
    const batch = await BatchService.update(String(req.params.id), req.dbUser!.email, req.body);
    sendResponse(res, { message: "Batch updated", data: batch });
  }) satisfies RequestHandler,

  remove: (async (req, res) => {
    await BatchService.remove(String(req.params.id), req.dbUser!.email);
    sendResponse(res, { message: "Batch deleted" });
  }) satisfies RequestHandler,

  changeStatus: (async (req, res) => {
    const result = await BatchService.changeStatus(String(req.params.id), req.dbUser!.email, req.body.status);
    const moved = result.orders.reduce((n, o) => n + o.count, 0);
    const refunds = result.orders.find((o) => o.paymentStatus === "refund_pending")?.count ?? 0;
    const message =
      result.to === "cancelled"
        ? `Batch cancelled. ${refunds} paid order(s) are now refund pending; process the refunds in the SSLCommerz merchant panel.`
        : `Batch marked ${result.to}. ${moved} order(s) updated.`;
    sendResponse(res, { message, data: result });
  }) satisfies RequestHandler,

  operatorStats: (async (req, res) => {
    const stats = await BatchService.operatorStats(req.dbUser!.email);
    sendResponse(res, { message: "Operator statistics retrieved", data: stats });
  }) satisfies RequestHandler,

  ordersOfOwnedBatch: (async (req, res) => {
    const data = await BatchService.ordersForOwnedBatch(req.ownedBatch!);
    sendResponse(res, { message: "Batch orders retrieved", data });
  }) satisfies RequestHandler,
};
