import type { TransactionStatus } from "../../constants/enums.js";
import { GatewayError, sslcommerz, type GatewayTransaction } from "../../lib/sslcommerz.js";
import { ApiError } from "../../utils/ApiError.js";
import { Order } from "../order/order.model.js";
import { Payment } from "./payment.model.js";
import {
  field,
  findOrder,
  outcomeOf,
  recordUnpaidAttempt,
  settleValidPayment,
  type OrderSnapshot,
  type PaymentOutcome,
  type SettlementResult,
} from "./payment.settlement.js";
import { StripePaymentService } from "./stripe.service.js";

export type { PaymentOutcome, SettlementResult } from "./payment.settlement.js";

/**
 * SSLCommerz settlement + the gateway-independent payment queries (docs/PAYMENTS.md).
 *
 * Trust model: the success / fail / cancel / IPN callbacks are PUBLIC form posts. Their fields are hints,
 * never facts. A payment counts only after the Validation API confirms it and it matches the stored order
 * (tran_id, amount, currency, order id). The state changes themselves live in payment.settlement.ts
 * (shared with Stripe): conditional, idempotent, one transaction each.
 */

const PAID_GATEWAY_STATUSES = new Set(["VALID", "VALIDATED"]);
const toPaisa = (amount: string | undefined) => Math.round(Number.parseFloat(amount ?? "") * 100);

/** Why a Validation API answer cannot settle this order, or null when it can. */
export function validationProblem(order: OrderSnapshot, v: GatewayTransaction): string | null {
  if (!PAID_GATEWAY_STATUSES.has(v.status)) return `Gateway status is ${v.status || "missing"}`;
  if (v.tran_id !== order.tranId) return "Transaction id does not match the order";
  if ((v.currency_type || v.currency) !== "BDT") return "Currency is not BDT";
  const paid = toPaisa(v.amount);
  if (!Number.isFinite(paid) || paid !== Math.round((order.totalAmount ?? -1) * 100)) {
    return `Amount ${v.amount ?? "?"} does not match the order total ${order.totalAmount}`;
  }
  if (v.value_a && v.value_a !== String(order._id)) return "The payment belongs to a different order";
  return null;
}

/** Validation API → settle, or record a FAILED attempt. If SSLCommerz cannot be reached, change NOTHING. */
async function validateAndSettle(order: OrderSnapshot, valId: string): Promise<SettlementResult> {
  let v: GatewayTransaction;
  try {
    v = await sslcommerz.validate(valId);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err;
    // The buyer may well have paid: leave the order pending; IPN or "check payment" will settle it.
    console.warn(`[payment] could not validate ${order.tranId}: ${err.message}`);
    return { outcome: "pending", tranId: order.tranId };
  }

  const problem = validationProblem(order, v);
  if (!problem) {
    return settleValidPayment(order, {
      gateway: "sslcommerz",
      valId: field(v.val_id, 100) || valId,
      cardType: v.card_type,
      cardIssuer: v.card_issuer,
      bankTranId: v.bank_tran_id,
      gatewayStatus: v.status,
      gatewayTranDate: v.tran_date,
      riskLevel: v.risk_level,
    });
  }

  console.warn(`[payment] rejected validation for ${order.tranId}: ${problem}`);
  await recordUnpaidAttempt(order, "FAILED", {
    gateway: "sslcommerz",
    gatewayStatus: field(v.status, 40) || "UNKNOWN",
    reason: problem,
    bankTranId: field(v.bank_tran_id, 100),
    cardType: field(v.card_type, 100),
  });
  const current = await Order.findById(order._id).lean<OrderSnapshot>();
  return { outcome: current ? outcomeOf(current) : "failed", tranId: order.tranId };
}

/**
 * Ask SSLCommerz whether this tran_id has a successful payment. Returns its val_id, or null.
 * Throws GatewayError when SSLCommerz cannot be asked.
 */
async function findPaidValId(tranId: string): Promise<string | null> {
  const found = await sslcommerz.queryByTranId(tranId);
  const paid = found.find((t) => PAID_GATEWAY_STATUSES.has(t.status) && t.tran_id === tranId && t.val_id);
  return paid?.val_id ?? null;
}

async function handleUnpaidCallback(body: Record<string, unknown>, kind: "FAILED" | "CANCELLED"): Promise<SettlementResult> {
  const order = await findOrder(field(body.tran_id, 64));
  if (!order) return { outcome: "unknown" };
  const asked: PaymentOutcome = kind === "CANCELLED" ? "cancelled" : "failed";
  // A Stripe order can never be changed by an SSLCommerz callback.
  if (order.paymentStatus !== "unpaid" || order.gateway === "stripe") return { outcome: outcomeOf(order), tranId: order.tranId };

  // Callbacks can arrive out of order (e.g. a late "fail" after the IPN reported VALID). If SSLCommerz
  // has a successful payment for this tran_id, the buyer paid: settle instead of failing the order.
  try {
    const valId = await findPaidValId(order.tranId);
    if (valId) return validateAndSettle(order, valId);
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err; // unreachable → trust the fail/cancel for now
  }

  await recordUnpaidAttempt(order, kind, {
    gateway: "sslcommerz",
    gatewayStatus: field(body.status, 40) || kind,
    reason: field(body.error) || (kind === "CANCELLED" ? "Cancelled by the buyer" : "Payment failed"),
    bankTranId: field(body.bank_tran_id, 100),
    cardType: field(body.card_type, 100),
  });
  const current = await Order.findById(order._id).lean<OrderSnapshot>();
  const now = current ? outcomeOf(current) : "failed";
  return { outcome: now === "failed" ? asked : now, tranId: order.tranId };
}

export const PaymentService = {
  /** The caller's own payment history (buyerEmail from the verified token). */
  async listForBuyer(buyerEmail: string) {
    return Payment.find({ buyerEmail }).sort({ createdAt: -1 }).lean();
  },

  /** Admin: every transaction + the total of VALID payments. */
  async listAll(status?: TransactionStatus) {
    const [payments, revenue] = await Promise.all([
      Payment.find(status ? { status } : {}).sort({ createdAt: -1 }).lean(),
      Payment.aggregate<{ total: number }>([
        { $match: { status: "VALID" } },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]),
    ]);
    return { payments, totalValidRevenue: revenue[0]?.total ?? 0 };
  },

  /** POST /payments/sslcommerz/success: the browser redirect. Only the Validation API decides. */
  async handleSuccess(body: Record<string, unknown>): Promise<SettlementResult> {
    const order = await findOrder(field(body.tran_id, 64));
    if (!order) return { outcome: "unknown" };
    if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId: order.tranId }; // repeat
    if (order.gateway === "stripe") return { outcome: outcomeOf(order), tranId: order.tranId }; // not ours
    const valId = field(body.val_id, 100);
    if (!valId) return { outcome: outcomeOf(order), tranId: order.tranId }; // nothing to validate
    return validateAndSettle(order, valId);
  },

  handleFail: (body: Record<string, unknown>) => handleUnpaidCallback(body, "FAILED"),
  handleCancel: (body: Record<string, unknown>) => handleUnpaidCallback(body, "CANCELLED"),

  /**
   * POST /payments/sslcommerz/ipn: server-to-server notice (reaches us even if the buyer closed the tab).
   * VALID → validated like the success redirect; anything else → an unpaid attempt.
   */
  async handleIpn(body: Record<string, unknown>): Promise<SettlementResult> {
    const status = field(body.status, 40).toUpperCase();
    if (PAID_GATEWAY_STATUSES.has(status)) return PaymentService.handleSuccess(body);
    return handleUnpaidCallback({ ...body, error: field(body.error) || `Gateway reported ${status || "no status"}` }, status === "CANCELLED" ? "CANCELLED" : "FAILED");
  },

  /**
   * POST /orders/by-tran/:tranId/verify-payment (buyer, own order): when a callback was missed or could not
   * be validated, ask SSLCommerz by tran_id and settle if it shows a successful payment.
   */
  async reconcile(buyerEmail: string, tranId: string): Promise<SettlementResult> {
    const order = await Order.findOne({ tranId, buyerEmail }).lean<OrderSnapshot>();
    if (!order) throw ApiError.notFound("Order not found");
    if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId };
    if (order.gateway === "stripe") return StripePaymentService.reconcileOrder(order);
    if (!sslcommerz.isConfigured()) throw new ApiError(503, "PAYMENT_NOT_CONFIGURED", "Online payment is not set up yet.");
    let valId: string | null;
    try {
      valId = await findPaidValId(tranId);
    } catch (err) {
      if (!(err instanceof GatewayError)) throw err;
      throw new ApiError(502, "PAYMENT_GATEWAY_ERROR", "Could not reach SSLCommerz to check this payment. Please try again in a moment.");
    }
    if (!valId) return { outcome: outcomeOf(order), tranId };
    return validateAndSettle(order, valId);
  },
};
