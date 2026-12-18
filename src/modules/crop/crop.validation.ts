import { z } from "zod";
import { CROP_CATEGORIES } from "../../constants/enums.js";

/** GET /crops: `?active=true` for the operator dropdown, `?category=` filter. */
export const cropListQuery = z.object({
  active: z.enum(["true", "false"]).optional(),
  category: z.enum(CROP_CATEGORIES).optional(),
});
