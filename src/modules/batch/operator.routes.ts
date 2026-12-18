import { Router } from "express";
import { verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { BatchController } from "./batch.controller.js";

/** /api/operator: the caller's own operator statistics (scoped by the verified token's email). */
const router = Router();

router.get("/stats", verifyToken, ...verifyVerifiedOperator, BatchController.operatorStats);

export const OperatorRoutes = router;
