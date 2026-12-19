import express, { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { idParam } from "../../middlewares/objectIdParam.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { attachUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { ApiError } from "../../utils/ApiError.js";
import { PhotoController } from "./photo.controller.js";
import { PHOTO_MAX_BYTES, PHOTO_TYPES } from "./photo.rules.js";

/** /api/photos: upload (any logged-in account) and public read. The upload body is the file itself. */
const router = Router();

const uploadLimit = rateLimit({
  windowMs: 60 * 60_000,
  limit: 30,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: (req) => `photo:${req.user?.id ?? "anonymous"}`,
  handler: (_req, _res, next) => next(new ApiError(429, "RATE_LIMITED", "You have uploaded many photos in the last hour. Please try again later.")),
});

// The body is read only after the account is known, so anonymous callers cannot send megabytes.
router.post("/", verifyToken, attachUser, uploadLimit, express.raw({ type: [...PHOTO_TYPES], limit: PHOTO_MAX_BYTES }), PhotoController.upload);
router.get("/:id", validateRequest({ params: idParam }), PhotoController.read);

export const PhotoRoutes = router;
