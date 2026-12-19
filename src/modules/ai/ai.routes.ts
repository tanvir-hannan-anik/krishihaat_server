import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyAdmin, verifyUser, verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { AiController } from "./ai.controller.js";
import { aiRateLimits, writerRateLimits } from "./ai.rateLimit.js";
import { assistantBody, batchDescriptionBody, cropDescriptionBody, operatorAdviceBody } from "./ai.validation.js";

/** /api/ai: buyer Harvest Assistant (buyers only), writing help and advice (verified operators), crop descriptions (admins). */
const router = Router();

// Validation runs before the limits: an invalid request never reaches Gemini, so it does not use the buyer's budget.
const assistant = [verifyToken, verifyUser, validateRequest({ body: assistantBody }), ...aiRateLimits, AiController.assistant];
router.post("/assistant", ...assistant);
// Earlier contract name (docs/API.md before Segment 10); same handler and guards.
router.post("/chat", ...assistant);
router.post("/batch-description", verifyToken, ...verifyVerifiedOperator, validateRequest({ body: batchDescriptionBody }), ...writerRateLimits, AiController.batchDescription);
router.post("/operator-advice", verifyToken, ...verifyVerifiedOperator, validateRequest({ body: operatorAdviceBody }), ...writerRateLimits, AiController.operatorAdvice);
router.post("/crop-description", verifyToken, verifyAdmin, validateRequest({ body: cropDescriptionBody }), ...writerRateLimits, AiController.cropDescription);

export const AiRoutes = router;
