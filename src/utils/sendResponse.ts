import type { Response } from "express";

export type ResponseMeta = Record<string, unknown> & {
  page?: number;
  limit?: number;
  total?: number;
  totalPages?: number;
};

type Payload<T> = {
  statusCode?: number;
  message: string;
  data?: T;
  meta?: ResponseMeta;
};

/** The only way controllers send success responses: `{ success, message, data, meta? }`. */
export function sendResponse<T>(res: Response, { statusCode = 200, message, data, meta }: Payload<T>) {
  res.status(statusCode).json({
    success: true,
    message,
    data: data ?? null,
    ...(meta ? { meta } : {}),
  });
}
