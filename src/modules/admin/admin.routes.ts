import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { idParam } from "../../middlewares/objectIdParam.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyAdmin } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { batchStatusQuery } from "../batch/batch.validation.js";
import { CropController } from "../crop/crop.controller.js";
import { adminCropListQuery } from "../crop/crop.validation.js";
import { AdminController } from "./admin.controller.js";
import { adminPaymentsQuery, adminUsersQuery, verifyOperatorBody } from "./admin.validation.js";

/** /api/admin: every route is admin-only. */
const router = Router();
router.use(verifyToken, verifyAdmin);

router.get("/stats", notImplemented("Platform statistics"));
router.get("/users", validateRequest({ query: adminUsersQuery }), AdminController.listUsers);
router.patch("/users/:id/verify", validateRequest({ params: idParam, body: verifyOperatorBody }), AdminController.verifyOperator);
router.get("/crops", validateRequest({ query: adminCropListQuery }), CropController.listAll);
router.get("/batches", validateRequest({ query: batchStatusQuery }), AdminController.listBatches);
router.get("/payments", validateRequest({ query: adminPaymentsQuery }), AdminController.listPayments);

export const AdminRoutes = router;
