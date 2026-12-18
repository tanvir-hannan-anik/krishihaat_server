import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { PaymentService, type PaymentOutcome, type SettlementResult } from "./payment.service.js";

/** Client result pages (Next.js) for each outcome. */
const RESULT_PAGES: Record<PaymentOutcome, string> = {
  confirmed: "success",
  sold_out: "sold-out", // paid, but the batch sold out first → refund pending
  failed: "fail",
  cancelled: "cancel",
  pending: "pending", // could not be verified yet
  unknown: "fail",
};

const clientOrigin = () => env.CLIENT_URL[0] ?? "http://localhost:3000";
export const resultUrl = ({ outcome, tranId }: SettlementResult) =>
  `${clientOrigin()}/payment/${RESULT_PAGES[outcome]}${tranId && outcome !== "unknown" ? `?tranId=${encodeURIComponent(tranId)}` : ""}`;

type Handler = (body: Record<string, unknown>) => Promise<SettlementResult>;

/**
 * Browser callbacks (SSLCommerz posts a form, then the buyer lands on the client).
 * Always 303 → a client page, also on an internal error (→ "pending": the buyer may have paid,
 * and the order page can re-check through verify-payment).
 */
const browserCallback =
  (handle: Handler): RequestHandler =>
  async (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    let result: SettlementResult;
    try {
      result = await handle(body);
    } catch (err) {
      console.error("[payment] callback failed:", err instanceof Error ? err.message : err);
      const tranId = typeof body.tran_id === "string" && /^[A-Za-z0-9_-]{1,30}$/.test(body.tran_id) ? body.tran_id : undefined;
      result = { outcome: tranId ? "pending" : "unknown", tranId };
    }
    res.redirect(303, resultUrl(result));
  };

export const PaymentController = {
  listMine: (async (req, res) => {
    const payments = await PaymentService.listForBuyer(req.user!.email);
    sendResponse(res, { message: "Your payments retrieved", data: payments });
  }) satisfies RequestHandler,

  success: browserCallback(PaymentService.handleSuccess),
  fail: browserCallback(PaymentService.handleFail),
  cancel: browserCallback(PaymentService.handleCancel),

  /** Server-to-server IPN: JSON answer; errors go to the error handler (500) so SSLCommerz can retry. */
  ipn: (async (req, res) => {
    const result = await PaymentService.handleIpn((req.body ?? {}) as Record<string, unknown>);
    sendResponse(res, { message: "IPN received", data: { outcome: result.outcome } });
  }) satisfies RequestHandler,
};
