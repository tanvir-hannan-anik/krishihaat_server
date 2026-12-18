/**
 * Registers every Mongoose model (import side effects) and exposes them for scripts.
 * Exactly five application collections; BetterAuth's session/account/verification/jwks are managed by BetterAuth.
 */
import { User } from "./user/user.model.js";
import { Crop } from "./crop/crop.model.js";
import { Batch } from "./batch/batch.model.js";
import { Order } from "./order/order.model.js";
import { Payment } from "./payment/payment.model.js";

export const APP_MODELS = { User, Crop, Batch, Order, Payment } as const;
