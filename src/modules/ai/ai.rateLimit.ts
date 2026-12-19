import { rateLimit, type Options } from "express-rate-limit";
import { ApiError } from "../../utils/ApiError.js";

/**
 * Per-buyer limits for the Gemini assistant (runs AFTER verifyToken + verifyUser, so req.user is set).
 * Keyed by the account, not the IP: buyers behind one mobile-carrier IP do not share a budget.
 *
 * The store is in memory: on serverless hosts each warm instance counts separately, so this is a
 * guard against bursts and loops, not an exact quota. Gemini's own quota is still handled (429 → AI_RATE_LIMITED).
 */
const limiter = (windowMs: number, limit: number, message: string) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: (req) => `ai:${req.user?.id ?? "anonymous"}`,
    handler: (_req, _res, next) => next(new ApiError(429, "AI_RATE_LIMITED", message)),
  } satisfies Partial<Options>);

export const AI_RATE_LIMITS = { perMinute: 6, perDay: 50 } as const;

export const aiRateLimits = [
  limiter(60_000, AI_RATE_LIMITS.perMinute, `You can ask the assistant up to ${AI_RATE_LIMITS.perMinute} questions a minute. Please wait a moment.`),
  limiter(24 * 60 * 60_000, AI_RATE_LIMITS.perDay, `You have reached today's limit of ${AI_RATE_LIMITS.perDay} assistant questions. Please come back tomorrow.`),
];

/** Writing help and advice (operators, admins): the same budget per account, with its own wording. */
export const writerRateLimits = [
  limiter(60_000, AI_RATE_LIMITS.perMinute, "Moyna needs a short break. Please try again in a minute."),
  limiter(24 * 60 * 60_000, AI_RATE_LIMITS.perDay, "You have reached today's limit for Moyna's help. Please come back tomorrow."),
];
