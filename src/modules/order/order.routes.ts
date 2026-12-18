import { Router } from "express";
import { notImplemented } from "../../middlewares/notImplemented.js";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { OrderController } from "./order.controller.js";
import { myOrdersQuery, tranIdParam } from "./order.validation.js";

/** /api/orders: buyers only. Every read is scoped to the caller's own email. */
const router = Router();
router.use(verifyToken, verifyUser);

router.post("/", notImplemented("Placing pre-orders"));
router.get("/my", validateRequest({ query: myOrdersQuery }), OrderController.listMine);
router.get("/by-tran/:tranId", validateRequest({ params: tranIdParam }), OrderController.getMineByTranId);

export const OrderRoutes = router;
