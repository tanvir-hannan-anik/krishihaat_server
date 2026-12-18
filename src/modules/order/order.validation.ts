import { z } from "zod";
import { ORDER_STATUS } from "../../constants/enums.js";

export const myOrdersQuery = z.object({ status: z.enum(ORDER_STATUS).optional() });

export const tranIdParam = z.object({ tranId: z.string().trim().min(1).max(64) });
