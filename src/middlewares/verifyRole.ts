import type { RequestHandler } from "express";
import type { Role } from "../constants/enums.js";
import { User } from "../modules/user/user.model.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Challenge 2: role middlewares. Always run AFTER verifyToken.
 *
 * Trust model:
 *  - verifyToken proves WHO the caller is (signed JWT → user id + email).
 *  - WHAT they may do is decided here from the DATABASE record, never from the token's `role`
 *    claim, the request body, the URL or any header. An admin's verify/unverify (or a role change)
 *    therefore takes effect on the very next request, even with an unexpired token.
 *  - The account is looked up by the token's subject (user id) and its email must still match,
 *    so a token for a deleted or re-created account is rejected (401).
 *
 * Wrong role → 403 FORBIDDEN. Unverified operator on a verified-only route → 403 OPERATOR_NOT_VERIFIED.
 */
const loadUser: RequestHandler = async (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!req.dbUser) {
    const user = await User.findById(req.user.id)
      .select("name email image role isVerified phone district address farmName")
      .lean()
      .catch(() => null); // a non-ObjectId subject is simply "no such account"
    if (!user || user.email !== req.user.email) {
      return next(ApiError.unauthorized("Account not found. Please log in again."));
    }
    req.dbUser = {
      ...user,
      role: (user.role ?? "user") as Role,
      isVerified: Boolean(user.isVerified),
    } as Express.Request["dbUser"];
  }
  next();
};

const ROLE_NAMES: Record<Role, string> = { user: "buyers", operator: "operators", admin: "admins" };

const requireRole =
  (role: Role): RequestHandler =>
  async (req, res, next) => {
    await loadUser(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (req.dbUser!.role !== role) return next(ApiError.forbidden(`This action is only for ${ROLE_NAMES[role]}`));
      next();
    });
  };

/** Buyer-only routes (orders, payments, buyer AI). */
export const verifyUser = requireRole("user");
/** Operator-only routes. Does NOT require verification (dashboard, own batch list). */
export const verifyOperator = requireRole("operator");
/** Admin-only routes. */
export const verifyAdmin = requireRole("admin");

/**
 * Verified-operator routes (batch create / edit / delete / status, buyer lists, stats).
 * Use after verifyOperator. Re-checks the role itself so it can never be mounted in a way that
 * lets a non-operator through.
 */
export const requireVerifiedOperator: RequestHandler = (req, _res, next) => {
  if (!req.dbUser) return next(ApiError.unauthorized());
  if (req.dbUser.role !== "operator") return next(ApiError.forbidden(`This action is only for ${ROLE_NAMES.operator}`));
  if (!req.dbUser.isVerified) {
    return next(
      new ApiError(
        403,
        "OPERATOR_NOT_VERIFIED",
        "Your account is waiting for admin verification. You can manage batches after you are verified.",
      ),
    );
  }
  next();
};

/** verifyOperator + requireVerifiedOperator, the chain every verified-operator route uses. */
export const verifyVerifiedOperator: RequestHandler[] = [verifyOperator, requireVerifiedOperator];

/** Any logged-in role, with the fresh DB record attached (e.g. /users/me, profile). */
export const attachUser = loadUser;
