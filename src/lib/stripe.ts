import Stripe from "stripe";
import { env } from "../config/env.js";
import type { PaymentGatewayName } from "../constants/enums.js";
import { GatewayError } from "./sslcommerz.js";

/**
 * Stripe Checkout client (hosted payment page, one-time payment in BDT). Docs: https://docs.stripe.com/payments/checkout
 *
 * Rules (same as lib/sslcommerz.ts):
 *  - The secret key comes only from env (STRIPE_SECRET_KEY) and is never logged, returned or put in an error.
 *  - SDK failures become GatewayError, so callers can tell "Stripe said no" (REJECTED) from "we could not ask"
 *    (NETWORK) and "not set up" (NOT_CONFIGURED).
 *  - Methods are looked up on the exported object at call time, so tests can replace them with a fake gateway.
 */

const TIMEOUT_MS = 15_000;
/** Stripe only accepts expires_at between 30 minutes and 24 hours from now. */
const SESSION_LIFETIME_S = 30 * 60 + 60;

let client: Stripe | null = null;
let clientKey = "";

function stripe(): Stripe {
  const key = env.STRIPE_SECRET_KEY?.trim();
  if (!key) throw new GatewayError("NOT_CONFIGURED", "Stripe is not configured");
  if (!client || clientKey !== key) {
    client = new Stripe(key, { timeout: TIMEOUT_MS, maxNetworkRetries: 1, appInfo: { name: "KrishiHaat" } });
    clientKey = key;
  }
  return client;
}

/** Stripe error codes that mean "the amount is outside what Stripe accepts". */
const AMOUNT_CODES = new Set(["amount_too_small", "amount_too_large"]);

export class StripeAmountError extends Error {}

/** Map any SDK error to GatewayError (no secrets: Stripe's own messages never contain the key). */
function toGatewayError(err: unknown): never {
  if (err instanceof GatewayError) throw err;
  if (err instanceof Stripe.errors.StripeError) {
    if (err.code && AMOUNT_CODES.has(err.code)) throw new StripeAmountError(err.message);
    if (err instanceof Stripe.errors.StripeConnectionError) throw new GatewayError("NETWORK", "Stripe could not be reached");
    if (err instanceof Stripe.errors.StripeAuthenticationError || err instanceof Stripe.errors.StripePermissionError) {
      throw new GatewayError("NOT_CONFIGURED", "Stripe rejected the secret key");
    }
    if (err instanceof Stripe.errors.StripeInvalidRequestError) throw new GatewayError("REJECTED", `Stripe: ${err.message}`);
    throw new GatewayError("BAD_RESPONSE", `Stripe error (${err.type})`);
  }
  throw new GatewayError("NETWORK", "Stripe request failed");
}

export type CheckoutInput = {
  tranId: string;
  orderId: string;
  /** Taka, already computed and checked by the server. */
  totalAmount: number;
  productName: string;
  description: string;
  customerEmail: string;
  /** Where Stripe sends the browser back (server URLs; {CHECKOUT_SESSION_ID} is filled in by Stripe). */
  successUrl: string;
  cancelUrl: string;
};

/** The fields we read from a Checkout Session (normalised; amounts in paisa, currency upper-case). */
export type StripeCheckout = {
  id: string;
  /** open | complete | expired */
  status: string;
  /** paid | unpaid | no_payment_required */
  paymentStatus: string;
  amountTotal: number | null;
  currency: string;
  tranId: string;
  orderId: string;
  clientReferenceId: string;
  paymentIntentId: string;
  chargeId: string;
  cardBrand: string;
  cardCountry: string;
  createdAt: string;
};

function normalise(s: Stripe.Checkout.Session): StripeCheckout {
  const pi = s.payment_intent && typeof s.payment_intent === "object" ? s.payment_intent : null;
  const charge = pi?.latest_charge && typeof pi.latest_charge === "object" ? pi.latest_charge : null;
  const card = charge?.payment_method_details?.card;
  return {
    id: s.id,
    status: s.status ?? "",
    paymentStatus: s.payment_status,
    amountTotal: s.amount_total,
    currency: (s.currency ?? "").toUpperCase(),
    tranId: s.metadata?.tranId ?? "",
    orderId: s.metadata?.orderId ?? "",
    clientReferenceId: s.client_reference_id ?? "",
    paymentIntentId: pi?.id ?? (typeof s.payment_intent === "string" ? s.payment_intent : ""),
    chargeId: charge?.id ?? "",
    cardBrand: card?.brand ?? charge?.payment_method_details?.type ?? "",
    cardCountry: card?.country ?? "",
    createdAt: new Date(((charge?.created ?? s.created) || 0) * 1000).toISOString(),
  };
}

export const stripeGateway = {
  isConfigured(): boolean {
    return Boolean(env.STRIPE_SECRET_KEY?.trim());
  },

  webhookConfigured(): boolean {
    return Boolean(env.STRIPE_WEBHOOK_SECRET?.trim());
  },

  /** Open a hosted Checkout Session for exactly the server-computed total. One line item: the whole order. */
  async createCheckout(input: CheckoutInput): Promise<{ sessionId: string; url: string }> {
    try {
      const session = await stripe().checkout.sessions.create(
        {
          mode: "payment",
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency: "bdt",
                unit_amount: Math.round(input.totalAmount * 100),
                product_data: { name: input.productName, description: input.description },
              },
            },
          ],
          customer_email: input.customerEmail,
          client_reference_id: input.orderId,
          metadata: { tranId: input.tranId, orderId: input.orderId },
          payment_intent_data: { metadata: { tranId: input.tranId, orderId: input.orderId } },
          success_url: input.successUrl,
          cancel_url: input.cancelUrl,
          expires_at: Math.floor(Date.now() / 1000) + SESSION_LIFETIME_S,
        },
        // A retried create for the same order can never open a second session.
        { idempotencyKey: `kh-checkout-${input.tranId}` },
      );
      if (!session.url) throw new GatewayError("BAD_RESPONSE", "Stripe did not return a checkout URL");
      return { sessionId: session.id, url: session.url };
    } catch (err) {
      toGatewayError(err);
    }
  },

  /** Read a session from Stripe (never from the browser), with the card details of its charge. */
  async retrieveCheckout(sessionId: string): Promise<StripeCheckout> {
    try {
      const s = await stripe().checkout.sessions.retrieve(sessionId, { expand: ["payment_intent.latest_charge"] });
      return normalise(s);
    } catch (err) {
      toGatewayError(err);
    }
  },

  /** Close an open session so it can no longer be paid (buyer cancelled). Already-closed sessions are fine. */
  async expireCheckout(sessionId: string): Promise<void> {
    try {
      await stripe().checkout.sessions.expire(sessionId);
    } catch (err) {
      if (err instanceof Stripe.errors.StripeInvalidRequestError) return; // not open any more
      toGatewayError(err);
    }
  },

  /** Verify a webhook's signature over the RAW body. Throws when it is not from Stripe. */
  constructEvent(rawBody: Buffer, signature: string): Stripe.Event {
    const secret = env.STRIPE_WEBHOOK_SECRET?.trim();
    if (!secret) throw new GatewayError("NOT_CONFIGURED", "Stripe webhook secret is not configured");
    return stripe().webhooks.constructEvent(rawBody, signature, secret);
  },
};

/** The gateway NEW orders use (existing orders keep the gateway they were opened with). */
export function activeGateway(): PaymentGatewayName {
  return env.PAYMENT_PROVIDER ?? (env.STRIPE_SECRET_KEY?.trim() ? "stripe" : "sslcommerz");
}
