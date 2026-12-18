import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import { ZodError } from "zod";
import { isProduction } from "../config/env.js";
import { ApiError, type ErrorCode, type FieldError } from "../utils/ApiError.js";

type ErrorBody = {
  success: false;
  message: string;
  errorCode: ErrorCode;
  errors?: FieldError[];
  stack?: string;
};

type MongoDuplicateKeyError = Error & { code: number; keyValue?: Record<string, unknown> };

const isDuplicateKeyError = (err: unknown): err is MongoDuplicateKeyError =>
  err instanceof Error && "code" in err && (err as { code: unknown }).code === 11000;

/** Body-parser errors carry an HTTP status and a `type`. */
const isBodyParserError = (err: unknown): err is Error & { status: number; type: string } =>
  err instanceof Error && "type" in err && "status" in err;

function normalise(err: unknown): { status: number; body: ErrorBody } {
  if (err instanceof ApiError) {
    return {
      status: err.statusCode,
      body: { success: false, message: err.message, errorCode: err.errorCode, errors: err.errors },
    };
  }

  if (err instanceof ZodError) {
    return {
      status: 400,
      body: {
        success: false,
        message: "Please check the highlighted fields",
        errorCode: "VALIDATION_ERROR",
        errors: err.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    };
  }

  if (err instanceof mongoose.Error.ValidationError) {
    return {
      status: 400,
      body: {
        success: false,
        message: "Please check the highlighted fields",
        errorCode: "VALIDATION_ERROR",
        errors: Object.values(err.errors).map((e) => ({ path: e.path, message: e.message })),
      },
    };
  }

  if (err instanceof mongoose.Error.CastError) {
    return {
      status: 400,
      body: { success: false, message: `Invalid value for "${err.path}"`, errorCode: "INVALID_ID" },
    };
  }

  if (isDuplicateKeyError(err)) {
    // Expose field NAMES only, never the conflicting values.
    const fields = Object.keys(err.keyValue ?? {});
    return {
      status: 409,
      body: {
        success: false,
        message: fields.length ? `A record with this ${fields.join(", ")} already exists` : "Duplicate record",
        errorCode: "DUPLICATE",
        errors: fields.map((path) => ({ path, message: "Already exists" })),
      },
    };
  }

  if (isBodyParserError(err)) {
    if (err.type === "entity.parse.failed") {
      return { status: 400, body: { success: false, message: "Malformed JSON body", errorCode: "INVALID_JSON" } };
    }
    if (err.type === "entity.too.large") {
      return { status: 413, body: { success: false, message: "Request body is too large", errorCode: "PAYLOAD_TOO_LARGE" } };
    }
  }

  if (
    err instanceof mongoose.Error.MongooseServerSelectionError ||
    (err instanceof Error && /^Mongo(Network|ServerSelection|NotConnected)/.test(err.name))
  ) {
    return {
      status: 503,
      body: {
        success: false,
        message: "The service is temporarily unavailable. Please try again shortly.",
        errorCode: "SERVICE_UNAVAILABLE",
      },
    };
  }

  return {
    status: 500,
    body: { success: false, message: "Something went wrong. Please try again.", errorCode: "INTERNAL_ERROR" },
  };
}

/** The single place that turns errors into HTTP responses. Mounted last. */
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  const { status, body } = normalise(err);

  // Details go to the server log only, never to the client.
  if (status === 501) {
    // Intentional "not built yet" placeholder (see middlewares/notImplemented.ts): not a server fault.
  } else if (status === 503) {
    console.warn(`[error] ${req.method} ${req.originalUrl} → 503 ${(err as Error).name}`);
  } else if (status >= 500) {
    console.error(`[error] ${req.method} ${req.originalUrl} →`, err);
  }

  // Stack traces help while developing, but only for unexpected (5xx) errors and never in production.
  if (!isProduction && status >= 500 && err instanceof Error) body.stack = err.stack;
  if (!body.errors?.length) delete body.errors;

  res.status(status).json(body);
};
