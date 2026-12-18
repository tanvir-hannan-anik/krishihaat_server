import type { RequestHandler } from "express";
import { env } from "../../config/env.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { GatewayError } from "../../lib/sslcommerz.js";
import { stripeGateway } from "../../lib/stripe.js";
import { PaymentService, type PaymentOutcome, type SettlementResult } from "./payment.service.js";
import { StripePaymentService } from "./stripe.service.js";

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

type Handler = (fields: Record<string, unknown>) => Promise<SettlementResult>;

/**
 * Browser callbacks (SSLCommerz posts a form, then the buyer lands on the client).
 * Always 303 → a client page, also on an internal error (→ "pending": the buyer may have paid,
 * and the order page can re-check through verify-payment).
 */
const browserCallback =
  (handle: Handler, from: "body" | "query" = "body"): RequestHandler =>
  async (req, res) => {
    const body = ((from === "query" ? req.query : req.body) ?? {}) as Record<string, unknown>;
    let result: SettlementResult;
    try {
      result = await handle(body);
    } catch (err) {
      console.error("[payment] callback failed:", err instanceof Error ? err.message : err);
      const raw = from === "query" ? body.tranId : body.tran_id; // SSLCommerz posts tran_id; our Stripe URLs carry tranId
      const tranId = typeof raw === "string" && /^[A-Za-z0-9_-]{1,30}$/.test(raw) ? raw : undefined;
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

  // Stripe Checkout sends the browser back with a GET to the URLs we gave it (?tranId=…).
  stripeSuccess: browserCallback(StripePaymentService.handleSuccess, "query"),
  stripeCancel: browserCallback(StripePaymentService.handleCancel, "query"),

  /**
   * Stripe webhook (mounted in app.ts with express.raw, before express.json: the signature covers the raw bytes).
   * 400 for a bad signature; 500 on our own errors so Stripe retries; 200 otherwise.
   */
  stripeWebhook: (async (req, res) => {
    if (!stripeGateway.webhookConfigured()) {
      res.status(503).json({ success: false, message: "Stripe webhook is not configured", error: { code: "PAYMENT_NOT_CONFIGURED" } });
      return;
    }
    const signature = req.headers["stripe-signature"];
    let event;
    try {
      if (typeof signature !== "string" || !Buffer.isBuffer(req.body)) throw new Error("missing signature or body");
      event = stripeGateway.constructEvent(req.body, signature);
    } catch (err) {
      if (err instanceof GatewayError) throw err;
      res.status(400).json({ success: false, message: "Invalid Stripe signature", error: { code: "BAD_SIGNATURE" } });
      return;
    }
    const result = await StripePaymentService.handleWebhookEvent(event);
    sendResponse(res, { message: "Webhook received", data: { type: event.type, outcome: result?.outcome ?? "ignored" } });
  }) satisfies RequestHandler,

  /** Server-to-server IPN: JSON answer; errors go to the error handler (500) so SSLCommerz can retry. */
  ipn: (async (req, res) => {
    const result = await PaymentService.handleIpn((req.body ?? {}) as Record<string, unknown>);
    sendResponse(res, { message: "IPN received", data: { outcome: result.outcome } });
  }) satisfies RequestHandler,
};
