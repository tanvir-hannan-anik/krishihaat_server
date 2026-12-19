import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { BatchController } from "./batch.controller.js";
import { priceHintQuery } from "./batch.validation.js";

/** /api/operator: the caller's own operator statistics (scoped by the verified token's email). */
const router = Router();

router.get("/stats", verifyToken, ...verifyVerifiedOperator, BatchController.operatorStats);
router.get("/price-hint", verifyToken, ...verifyVerifiedOperator, validateRequest({ query: priceHintQuery }), BatchController.priceHint);

export const OperatorRoutes = router;
