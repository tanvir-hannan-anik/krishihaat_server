import type { RequestHandler } from "express";
import { toNodeHandler } from "better-auth/node";
import { getAuth } from "../../lib/auth.js";

let nodeHandler: ReturnType<typeof toNodeHandler> | undefined;

/**
 * Handles every /api/auth/* request with BetterAuth.
 * Must be mounted BEFORE express.json(): BetterAuth reads the raw request body itself.
 */
export const authHandler: RequestHandler = async (req, res, next) => {
  try {
    nodeHandler ??= toNodeHandler(await getAuth());
    await nodeHandler(req, res);
  } catch (err) {
    next(err);
  }
};
