import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { verifyUser, verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";

/** /api/ai: buyer assistant (buyers only) and the operator description writer (verified operators). */
const router = Router();

router.post("/chat", verifyToken, verifyUser, notImplemented("The Moyna assistant"));
router.post("/batch-description", verifyToken, ...verifyVerifiedOperator, notImplemented("The description writer"));

export const AiRoutes = router;
