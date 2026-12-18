import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { idParam } from "../../middlewares/objectIdParam.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyOperator, verifyVerifiedOperator } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { BatchController } from "./batch.controller.js";
import { requireBatchOwner } from "./batch.guards.js";
import { batchStatusQuery, createBatchBody, publicBatchListQuery, updateBatchBody } from "./batch.validation.js";

/**
 * /api/batches. Guard order: token (401) → role (403) → verified (403) → id shape (400) → owner (404/403).
 * Static paths (/mine) are declared before /:id.
 */
const router = Router();
const ownedBatch = [verifyToken, ...verifyVerifiedOperator, validateRequest({ params: idParam }), requireBatchOwner];

// Public
router.get("/", validateRequest({ query: publicBatchListQuery }), BatchController.listPublic);

// Operator (verification not required: an unverified operator can still see the empty list)
router.get("/mine", verifyToken, verifyOperator, validateRequest({ query: batchStatusQuery }), BatchController.listMine);

router.get("/:id", validateRequest({ params: idParam }), BatchController.getPublic);

// Verified operator
router.post("/", verifyToken, ...verifyVerifiedOperator, validateRequest({ body: createBatchBody }), BatchController.create);
router.patch("/:id", ...ownedBatch, validateRequest({ body: updateBatchBody }), BatchController.update);
router.delete("/:id", ...ownedBatch, BatchController.remove);
router.patch("/:id/status", ...ownedBatch, notImplemented("Batch status updates"));
router.get("/:id/orders", ...ownedBatch, BatchController.ordersOfOwnedBatch);

export const BatchRoutes = router;
