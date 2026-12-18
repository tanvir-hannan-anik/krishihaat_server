import { Router } from "express";
import { idParam } from "../../middlewares/objectIdParam.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyAdmin } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { CropController } from "./crop.controller.js";
import { createCropBody, publicCropListQuery, updateCropBody } from "./crop.validation.js";

/** /api/crops: public reads (active crops only), admin-only writes. The full admin list is GET /api/admin/crops. */
const router = Router();
const admin = [verifyToken, verifyAdmin];

router.get("/", validateRequest({ query: publicCropListQuery }), CropController.listActive);
router.get("/:id", validateRequest({ params: idParam }), CropController.getActive);

router.post("/", ...admin, validateRequest({ body: createCropBody }), CropController.create);
router.patch("/:id", ...admin, validateRequest({ params: idParam, body: updateCropBody }), CropController.update);
router.delete("/:id", ...admin, validateRequest({ params: idParam }), CropController.remove);

export const CropRoutes = router;
