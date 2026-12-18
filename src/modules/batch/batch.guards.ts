import type { RequestHandler } from "express";
import { ApiError } from "../../utils/ApiError.js";
import { BatchService } from "./batch.service.js";

/**
 * Ownership guard for /batches/:id write and buyer-list routes. Runs after the role guards.
 * The owner is the authenticated operator (token subject, re-read from the DB); the batch's
 * operatorEmail must match it. Guessing another operator's batch id → 403.
 */
export const requireBatchOwner: RequestHandler = async (req, _res, next) => {
  if (!req.dbUser) return next(ApiError.unauthorized());
  const batch = await BatchService.findOwned(String(req.params.id), req.dbUser.email);
  req.ownedBatch = batch as unknown as Express.Request["ownedBatch"];
  next();
};
