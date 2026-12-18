import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { idParam } from "../../middlewares/objectIdParam.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyAdmin } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { CropController } from "./crop.controller.js";
import { cropListQuery } from "./crop.validation.js";

/** /api/crops: public reads, admin-only writes. */
const router = Router();
const admin = [verifyToken, verifyAdmin];

router.get("/", validateRequest({ query: cropListQuery }), CropController.list);
router.get("/:id", validateRequest({ params: idParam }), CropController.getById);

router.post("/", ...admin, notImplemented("Creating crops"));
router.patch("/:id", ...admin, validateRequest({ params: idParam }), notImplemented("Updating crops"));
router.delete("/:id", ...admin, validateRequest({ params: idParam }), notImplemented("Deleting crops"));

export const CropRoutes = router;
