import { Router } from "express";
import { validateRequest } from "../../middlewares/validateRequest.js";
import { verifyUser } from "../../middlewares/verifyRole.js";
import { verifyToken } from "../../middlewares/verifyToken.js";
import { OrderController } from "./order.controller.js";
import { createOrderBody, myOrdersQuery, tranIdParam } from "./order.validation.js";

/** /api/orders: buyers only. Every read is scoped to the caller's own email. */
const router = Router();
router.use(verifyToken, verifyUser);

router.post("/", validateRequest({ body: createOrderBody }), OrderController.create);
router.get("/my", validateRequest({ query: myOrdersQuery }), OrderController.listMine);
router.get("/by-tran/:tranId", validateRequest({ params: tranIdParam }), OrderController.getMineByTranId);
router.post("/by-tran/:tranId/verify-payment", validateRequest({ params: tranIdParam }), OrderController.verifyPayment);

export const OrderRoutes = router;
