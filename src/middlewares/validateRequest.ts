import type { RequestHandler } from "express";
import type { ZodType } from "zod";

type Schemas = { body?: ZodType; query?: ZodType; params?: ZodType };

/**
 * Validates and replaces req.body / req.query / req.params with the parsed (typed, coerced) values.
 * A ZodError is passed to errorHandler → 400 VALIDATION_ERROR with per-field messages.
 */
export const validateRequest =
  (schemas: Schemas): RequestHandler =>
  async (req, _res, next) => {
    if (schemas.params) req.params = (await schemas.params.parseAsync(req.params)) as typeof req.params;
    if (schemas.body) req.body = await schemas.body.parseAsync(req.body ?? {});
    if (schemas.query) {
      const query = await schemas.query.parseAsync(req.query);
      // Express 5 exposes req.query through a getter, so redefine it rather than assigning.
      Object.defineProperty(req, "query", { value: query, writable: true, enumerable: true, configurable: true });
    }
    next();
  };
