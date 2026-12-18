import type { RequestHandler } from "express";
import type { BatchStatus } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { BatchService } from "./batch.service.js";

export const BatchController = {
  listPublic: (async (req, res) => {
    const { batches, meta } = await BatchService.listPublic(req.query as unknown as { page: number; limit: number });
    sendResponse(res, { message: "Batches retrieved", data: batches, meta });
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

  ordersOfOwnedBatch: (async (req, res) => {
    const data = await BatchService.ordersForOwnedBatch(req.ownedBatch!);
    sendResponse(res, { message: "Batch orders retrieved", data });
  }) satisfies RequestHandler,
};
