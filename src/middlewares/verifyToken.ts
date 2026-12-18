import type { RequestHandler } from "express";
import { ROLES, type Role } from "../constants/enums.js";
import { getAuth } from "../lib/auth.js";
import { ApiError } from "../utils/ApiError.js";

type VerifyJwtApi = {
  verifyJWT(input: { body: { token: string } }): Promise<{
    payload: { sub?: string; email?: string; role?: string } | null;
  }>;
};

/**
 * Challenge 2: verifyToken.
 * Expects `Authorization: Bearer <jwt>`, where the JWT comes from BetterAuth's JWT plugin
 * (client: authClient.token() → GET /api/auth/token).
 * Verified IN-PROCESS with auth.api.verifyJWT: signature (EdDSA, keys in the `jwks` collection),
 * expiry, issuer and audience. Missing / invalid / expired → 401.
 */
export const verifyToken: RequestHandler = async (req, _res, next) => {
  const header = req.headers.authorization ?? "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) return next(ApiError.unauthorized("Missing access token"));

  const auth = await getAuth();
  // verifyJWT is a server-only endpoint of the jwt plugin; its path-less type is not surfaced on
  // auth.api by InferAPI, so it is typed here explicitly (runtime presence is covered by tests).
  const api = auth.api as unknown as VerifyJwtApi;
  const { payload } = await api.verifyJWT({ body: { token } });

  if (!payload?.sub || typeof payload.email !== "string") {
    return next(ApiError.unauthorized("Your session has expired. Please log in again."));
  }

  const role = (ROLES as readonly string[]).includes(payload.role ?? "") ? (payload.role as Role) : "user";
  req.user = { id: payload.sub, email: payload.email.toLowerCase(), role };
  next();
};
