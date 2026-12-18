import { Router } from "express";
import { verifyUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { PaymentController } from "./payment.controller.js";

/**
 * /api/payments. Buyer history is protected. The SSLCommerz success/fail/cancel callbacks are
 * gateway-facing (no Bearer token; authenticity comes from val_id validation) and arrive with
 * the payment segment.
 */
const router = Router();

router.get("/my", verifyToken, verifyUser, PaymentController.listMine);

export const PaymentRoutes = router;
