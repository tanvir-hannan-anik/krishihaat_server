import { Router } from "express";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { UserController } from "./user.controller.js";

const router = Router();

// GET /api/users/me: any logged-in role. Used for guards and the operator verification banner.
router.get("/me", verifyToken, UserController.getMe);

export const UserRoutes = router;
