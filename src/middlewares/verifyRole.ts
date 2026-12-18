import type { RequestHandler } from "express";
import type { Role } from "../constants/enums.js";
import { User } from "../modules/user/user.model.js";
import { ApiError } from "../utils/ApiError.js";

/**
 * Challenge 2: role middlewares. Always run AFTER verifyToken.
 * The token's role is only a hint. The role (and isVerified) is re-read from the database by
 * req.user.email, so an admin change takes effect immediately. Wrong role → 403.
 */
const loadUser: RequestHandler = async (req, _res, next) => {
  if (!req.user) return next(ApiError.unauthorized());
  if (!req.dbUser) {
    const user = await User.findOne({ email: req.user.email })
      .select("name email image role isVerified phone district address farmName")
      .lean();
    if (!user) return next(ApiError.unauthorized("Account not found. Please log in again."));
    req.dbUser = { ...user, role: (user.role ?? "user") as Role, isVerified: Boolean(user.isVerified) } as Express.Request["dbUser"];
  }
  next();
};

const requireRole =
  (role: Role): RequestHandler =>
  async (req, res, next) => {
    await loadUser(req, res, (err?: unknown) => {
      if (err) return next(err);
      if (req.dbUser!.role !== role) return next(ApiError.forbidden(`This action is only for ${role}s`));
      next();
    });
  };

export const verifyUser = requireRole("user");
export const verifyOperator = requireRole("operator");
export const verifyAdmin = requireRole("admin");

/** Batch create / update / delete / status changes: operator AND isVerified. Use after verifyOperator. */
export const requireVerifiedOperator: RequestHandler = (req, _res, next) => {
  if (!req.dbUser?.isVerified) {
    return next(
      new ApiError(
        403,
        "OPERATOR_NOT_VERIFIED",
        "Your account is waiting for admin verification. You can create batches after you are verified.",
      ),
    );
  }
  next();
};

/** Any logged-in role, with the fresh DB record attached (e.g. /users/me, profile). */
export const attachUser = loadUser;
