import { Router } from "express";
import { requireDB } from "../middlewares/requireDB.js";
import { UserRoutes } from "../modules/user/user.routes.js";

/**
 * Mounts every feature module under /api. (/api/auth/* is handled by BetterAuth in app.ts.)
 * Added segment by segment:
 *   /crops (crop) · /batches, /operator (batch) · /orders (order) · /payments (payment) · /admin (admin) · /ai (ai)
 */
const router = Router();

// Every module route needs the database; ensure the cached connection first (serverless-safe).
router.use(requireDB);

router.use("/users", UserRoutes);

export default router;
