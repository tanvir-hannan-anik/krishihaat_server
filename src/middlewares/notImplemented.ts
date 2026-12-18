import type { RequestHandler } from "express";
import { ApiError } from "../utils/ApiError.js";

/**
 * Placeholder handler for an endpoint whose route and GUARDS are final but whose business logic
 * arrives in a later segment. It only runs after every guard has passed, so the authorization
 * contract is already enforced and testable: unauthenticated → 401, wrong role → 403, allowed → 501.
 */
export const notImplemented =
  (feature: string): RequestHandler =>
  (_req, _res, next) =>
    next(new ApiError(501, "NOT_IMPLEMENTED", `${feature} is not available yet`));
