import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";

/** /api/operator: the caller's own operator statistics (scoped by the token's email). */
const router = Router();

router.get("/stats", verifyToken, ...verifyVerifiedOperator, notImplemented("Operator statistics"));

export const OperatorRoutes = router;
