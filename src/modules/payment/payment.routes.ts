import { Router } from "express";
import { verifyUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { PaymentController } from "./payment.controller.js";

/**
 * /api/payments.
 * - GET /my: the buyer's own payment records.
 * - POST /sslcommerz/{success|fail|cancel|ipn}: gateway-facing, no Bearer token. They are public on purpose:
 *   nothing they post is trusted; a payment counts only after the SSLCommerz Validation API confirms it.
 */
const router = Router();

router.get("/my", verifyToken, verifyUser, PaymentController.listMine);

router.post("/sslcommerz/success", PaymentController.success);
router.post("/sslcommerz/fail", PaymentController.fail);
router.post("/sslcommerz/cancel", PaymentController.cancel);
router.post("/sslcommerz/ipn", PaymentController.ipn);

export const PaymentRoutes = router;
