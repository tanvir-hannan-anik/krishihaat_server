import { Router } from "express";
import { requireDB } from "../middlewares/requireDB.js";
import { AdminRoutes } from "../modules/admin/admin.routes.js";
import { AiRoutes } from "../modules/ai/ai.routes.js";
import { BatchRoutes } from "../modules/batch/batch.routes.js";
import { OperatorRoutes } from "../modules/batch/operator.routes.js";
import { CropRoutes } from "../modules/crop/crop.routes.js";
import { OrderRoutes } from "../modules/order/order.routes.js";
import { PaymentRoutes } from "../modules/payment/payment.routes.js";
import { PhotoRoutes } from "../modules/photo/photo.routes.js";
import { UserRoutes } from "../modules/user/user.routes.js";

/**
 * Mounts every feature module under /api. (/api/auth/* is handled by BetterAuth in app.ts.)
 * The guard of every route is listed in docs/API.md; each module's routes file applies it.
 */
const router = Router();

// Every module route needs the database; ensure the cached connection first (serverless-safe).
router.use(requireDB);

router.use("/users", UserRoutes);
router.use("/crops", CropRoutes);
router.use("/batches", BatchRoutes);
router.use("/operator", OperatorRoutes);
router.use("/orders", OrderRoutes);
router.use("/payments", PaymentRoutes);
router.use("/admin", AdminRoutes);
router.use("/ai", AiRoutes);
router.use("/photos", PhotoRoutes);

export default router;
