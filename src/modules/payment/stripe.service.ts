import type Stripe from "stripe";
import { GatewayError } from "../../lib/sslcommerz.js";
import { stripeGateway, type StripeCheckout } from "../../lib/stripe.js";
import { ApiError } from "../../utils/ApiError.js";
import { Order } from "../order/order.model.js";
import {
  field,
  findOrder,
  outcomeOf,
  recordUnpaidAttempt,
  settleValidPayment,
  type OrderSnapshot,
  type SettlementResult,
  type UnpaidInfo,
} from "./payment.settlement.js";

/**
 * Stripe Checkout settlement (docs/PAYMENTS.md §Stripe).
 *
 * Trust model: the success / cancel redirects are PUBLIC GET requests and the webhook body is only trusted
 * after its signature checks out. Either way the server then RE-READS the Checkout Session from Stripe by the
 * session id it stored on the order, and settles only when Stripe says "paid" and the session matches the order
 * (session id, tranId, order id, BDT, amount in paisa). Settlement itself is payment.settlement.ts (shared
 * with SSLCommerz): one VALID payment per tranId, atomic stock decrement, idempotent.
 */

const STRIPE_WEBHOOK_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired",
]);

/** Why a paid Checkout Session cannot settle this order, or null when it can. */
export function checkoutProblem(order: OrderSnapshot, s: StripeCheckout): string | null {
  if (s.id !== order.gatewaySessionId) return "Checkout session does not belong to the order";
  if (s.tranId !== order.tranId) return "Transaction id does not match the order";
  if (s.orderId !== String(order._id) || s.clientReferenceId !== String(order._id)) return "The payment belongs to a different order";
  if (s.currency !== "BDT") return "Currency is not BDT";
  if (s.amountTotal !== Math.round(order.totalAmount * 100)) {
    return `Amount ${s.amountTotal == null ? "?" : s.amountTotal / 100} does not match the order total ${order.totalAmount}`;
  }
  return null;
}

async function currentOutcome(order: OrderSnapshot): Promise<SettlementResult> {
  const now = await Order.findById(order._id).lean<OrderSnapshot>();
  return { outcome: now ? outcomeOf(now) : "unknown", tranId: order.tranId };
}

const unpaid = (gatewayStatus: string, reason: string, s?: StripeCheckout): UnpaidInfo => ({
  gateway: "stripe",
  gatewayStatus,
  reason,
  ...(s?.chargeId ? { bankTranId: s.chargeId } : {}),
  ...(s?.cardBrand ? { cardType: s.cardBrand } : {}),
});

async function settlePaid(order: OrderSnapshot, s: StripeCheckout): Promise<SettlementResult> {
  const problem = checkoutProblem(order, s);
  if (!problem) {
    return settleValidPayment(order, {
      gateway: "stripe",
      valId: s.paymentIntentId || s.id,
      cardType: s.cardBrand,
      cardIssuer: s.cardCountry,
      bankTranId: s.chargeId,
      gatewayStatus: "PAID",
      gatewayTranDate: s.createdAt,
    });
  }
  console.warn(`[payment] rejected Stripe session for ${order.tranId}: ${problem}`);
  await recordUnpaidAttempt(order, "FAILED", unpaid("MISMATCH", problem, s));
  return currentOutcome(order);
}

type SyncMode = {
  /** The buyer pressed "back" on Stripe: close the open session, then record CANCELLED. */
  cancel?: boolean;
  /** Reconcile asks: an unreachable Stripe is an error, not "pending". */
  strict?: boolean;
};

/**
 * Read the order's Checkout Session from Stripe and apply what it says. Unreachable Stripe → change NOTHING
 * (the buyer may have paid; the webhook or "check payment" settles it later).
 */
async function syncWithStripe(order: OrderSnapshot, mode: SyncMode = {}): Promise<SettlementResult> {
  if (order.paymentStatus !== "unpaid") return { outcome: outcomeOf(order), tranId: order.tranId };
  if (!order.gatewaySessionId) return { outcome: outcomeOf(order), tranId: order.tranId }; // session never opened

  try {
    let s = await stripeGateway.retrieveCheckout(order.gatewaySessionId);
    if (s.paymentStatus === "paid") return settlePaid(order, s);

    if (mode.cancel && s.status === "open") {
      // Close it so it can no longer be paid, then re-read: the buyer may have paid in the meantime.
      await stripeGateway.expireCheckout(s.id);
      s = await stripeGateway.retrieveCheckout(s.id);
      if (s.paymentStatus === "paid") return settlePaid(order, s);
    }

    if (s.status === "expired") {
      await recordUnpaidAttempt(
        order,
        mode.cancel ? "CANCELLED" : "FAILED",
        mode.cancel ? unpaid("CANCELLED", "Cancelled by the buyer") : unpaid("EXPIRED", "The Stripe checkout expired before payment"),
      );
      const now = await currentOutcome(order);
      return mode.cancel && now.outcome === "failed" ? { ...now, outcome: "cancelled" } : now;
    }
    return { outcome: outcomeOf(order), tranId: order.tranId }; // still open, or an async payment is processing
  } catch (err) {
    if (!(err instanceof GatewayError)) throw err;
    console.warn(`[payment] could not read Stripe session for ${order.tranId}: ${err.message}`);
    if (mode.strict) {
      throw new ApiError(502, "PAYMENT_GATEWAY_ERROR", "Could not reach Stripe to check this payment. Please try again in a moment.");
    }
    return { outcome: "pending", tranId: order.tranId };
  }
}

async function findStripeOrder(tranId: string): Promise<OrderSnapshot | null> {
  const order = await findOrder(tranId);
  return order && order.gateway === "stripe" ? order : null;
}

export const StripePaymentService = {
  /** GET /payments/stripe/success?tranId=…: the browser came back from Stripe. Only Stripe's own record decides. */
  async handleSuccess(query: Record<string, unknown>): Promise<SettlementResult> {
    const order = await findStripeOrder(field(query.tranId, 64));
    if (!order) return { outcome: "unknown" };
    return syncWithStripe(order);
  },

  /** GET /payments/stripe/cancel?tranId=…: the buyer left the Stripe page. */
  async handleCancel(query: Record<string, unknown>): Promise<SettlementResult> {
    const order = await findStripeOrder(field(query.tranId, 64));
    if (!order) return { outcome: "unknown" };
    return syncWithStripe(order, { cancel: true });
  },

  /** POST /payments/stripe/webhook, AFTER the signature was verified. Unrelated events are ignored. */
  async handleWebhookEvent(event: Stripe.Event): Promise<SettlementResult | null> {
    if (!STRIPE_WEBHOOK_EVENTS.has(event.type)) return null;
    const session = event.data.object as Stripe.Checkout.Session;
    const order = await findStripeOrder(field(session.metadata?.tranId, 64));
    if (!order || order.gatewaySessionId !== session.id) return null; // not one of ours
    if (event.type === "checkout.session.async_payment_failed") {
      await recordUnpaidAttempt(order, "FAILED", unpaid("FAILED", "The payment failed at Stripe"));
      return currentOutcome(order);
    }
    return syncWithStripe(order);
  },

  /** Buyer's "check payment" for a Stripe order (called from PaymentService.reconcile). */
  async reconcileOrder(order: OrderSnapshot): Promise<SettlementResult> {
    if (!stripeGateway.isConfigured()) throw new ApiError(503, "PAYMENT_NOT_CONFIGURED", "Online payment is not set up yet.");
    return syncWithStripe(order, { strict: true });
  },
};
