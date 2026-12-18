import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyUser, verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { AiController } from "./ai.controller.js";
import { aiRateLimits } from "./ai.rateLimit.js";
import { assistantBody } from "./ai.validation.js";

/** /api/ai: buyer Harvest Assistant (buyers only) and the operator description writer (verified operators). */
const router = Router();

// Validation runs before the limits: an invalid request never reaches Gemini, so it does not use the buyer's budget.
const assistant = [verifyToken, verifyUser, validateRequest({ body: assistantBody }), ...aiRateLimits, AiController.assistant];
router.post("/assistant", ...assistant);
// Earlier contract name (docs/API.md before Segment 10); same handler and guards.
router.post("/chat", ...assistant);
router.post("/batch-description", verifyToken, ...verifyVerifiedOperator, notImplemented("The description writer"));

export const AiRoutes = router;
