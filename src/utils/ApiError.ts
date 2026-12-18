export type FieldError = { path: string; message: string };

/** Machine-readable error codes shared with the client (see docs/CONVENTIONS.md). */
export type ErrorCode =
  | "VALIDATION_ERROR"
  | "INVALID_ID"
  | "INVALID_JSON"
  | "PAYLOAD_TOO_LARGE"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "OPERATOR_NOT_VERIFIED"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "CROP_IN_USE"
  | "CROP_INACTIVE"
  | "BATCH_HAS_ORDERS"
  | "BATCH_NOT_EDITABLE"
  | "BATCH_NOT_ORDERABLE"
  | "INVALID_STATUS_TRANSITION"
  | "INSUFFICIENT_STOCK"
  | "TOTAL_BELOW_SOLD"
  | "RATE_LIMITED"
  | "AI_RATE_LIMITED"
  | "PAYMENT_GATEWAY_ERROR"
  | "PAYMENT_NOT_CONFIGURED"
  | "AMOUNT_OUT_OF_RANGE"
  | "AI_UNAVAILABLE"
  | "SERVICE_UNAVAILABLE"
  | "NOT_IMPLEMENTED"
  | "INTERNAL_ERROR";

/** Expected, client-safe error. Anything else is reported as a generic 500. */
export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly errorCode: ErrorCode,
    message: string,
    public readonly errors?: FieldError[],
  ) {
    super(message);
    this.name = "ApiError";
  }

  static badRequest(message: string, errors?: FieldError[]) {
    return new ApiError(400, "VALIDATION_ERROR", message, errors);
  }
  static unauthorized(message = "Please log in to continue") {
    return new ApiError(401, "UNAUTHORIZED", message);
  }
  static forbidden(message = "You do not have permission to do this") {
    return new ApiError(403, "FORBIDDEN", message);
  }
  static notFound(message = "Resource not found") {
    return new ApiError(404, "NOT_FOUND", message);
  }
  static conflict(errorCode: ErrorCode, message: string) {
    return new ApiError(409, errorCode, message);
  }
}
