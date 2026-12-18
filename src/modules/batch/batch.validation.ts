import { z } from "zod";
import { BATCH_STATUS } from "../../constants/enums.js";

/** GET /batches (public). Full search / filter / sort arrives with the batch listing segment. */
export const publicBatchListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(24).default(9),
});

/** GET /batches/mine and GET /admin/batches. */
export const batchStatusQuery = z.object({
  status: z.enum(BATCH_STATUS).optional(),
});
