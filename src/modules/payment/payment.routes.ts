import { Router } from "express";
import { verifyUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { PaymentController } from "./payment.controller.js";

/**
 * /api/payments.
 * - GET /my: the buyer's own payment records.
 * - POST /sslcommerz/{success|fail|cancel|ipn}: gateway-facing, no Bearer token. They are public on purpose:
 *   nothing they post is trusted; a payment counts only after the SSLCommerz Validation API confirms it.
 * - GET /stripe/{success|cancel}?tranId=…: where Stripe Checkout sends the browser back. Public for the same
 *   reason: the server re-reads the Checkout Session from Stripe before anything changes.
 * - POST /stripe/webhook is mounted in app.ts (it needs the raw body for the signature check).
 */
const router = Router();

router.get("/my", verifyToken, verifyUser, PaymentController.listMine);

router.post("/sslcommerz/success", PaymentController.success);
router.post("/sslcommerz/fail", PaymentController.fail);
router.post("/sslcommerz/cancel", PaymentController.cancel);
router.post("/sslcommerz/ipn", PaymentController.ipn);

router.get("/stripe/success", PaymentController.stripeSuccess);
router.get("/stripe/cancel", PaymentController.stripeCancel);

export const PaymentRoutes = router;
