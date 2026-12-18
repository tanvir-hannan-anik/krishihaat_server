import { isValidObjectId } from "mongoose";
import { z } from "zod";

/** zod schema for an ObjectId route/body value. */
export const objectId = (label = "id") =>
  z.string().refine((v) => isValidObjectId(v), { message: `Invalid ${label}` });

/** `validateRequest({ params: idParam })` for routes like /:id */
export const idParam = z.object({ id: objectId() });
