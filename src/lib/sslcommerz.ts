import { env } from "../config/env.js";

/**
 * Minimal SSLCommerz v4 client (no SDK): session init, validation by val_id, and transaction
 * query by tran_id. Docs: https://developer.sslcommerz.com/doc/v4/
 *
 * Rules:
 *  - Credentials come only from env (SSLCOMMERZ_STORE_ID / SSLCOMMERZ_STORE_PASSWORD) and are never
 *    logged, returned or put in an error message.
 *  - Every call has a timeout. Network / HTTP / parse problems throw GatewayError, so callers can tell
 *    "the gateway said no" (a result) apart from "we could not ask" (an exception).
 *  - Methods are looked up on the exported object at call time, so tests can replace them with a fake gateway.
 */

const HOST = () => (env.SSLCOMMERZ_IS_LIVE ? "https://securepay.sslcommerz.com" : "https://sandbox.sslcommerz.com");
const TIMEOUT_MS = 15_000;


export type GatewayErrorKind = "NOT_CONFIGURED" | "NETWORK" | "BAD_RESPONSE" | "REJECTED";
export class GatewayError extends Error {
  constructor(
    public readonly kind: GatewayErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "GatewayError";
  }
}

export type InitSessionInput = {
  tranId: string;
  totalAmount: number;
  productName: string;
  productCategory: string;
  customer: { name: string; email: string; phone: string; address: string; city: string };
  /** Echoed back by SSLCommerz in callbacks/validation (we put the order id here). */
  valueA?: string;
};

/** The fields we use from the Validation API / transaction query (all strings, as SSLCommerz sends them). */
export type GatewayTransaction = {
  status: string; // VALID | VALIDATED | INVALID_TRANSACTION (validation) · VALID | VALIDATED | PENDING | FAILED (query)
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency?: string;
  currency_type?: string;
  currency_amount?: string;
  bank_tran_id?: string;
  card_type?: string;
  card_issuer?: string;
  card_brand?: string;
  tran_date?: string;
  risk_level?: string;
  risk_title?: string;
  value_a?: string;
  error?: string;
};

function credentials() {
  const storeId = env.SSLCOMMERZ_STORE_ID?.trim();
  const storePassword = env.SSLCOMMERZ_STORE_PASSWORD?.trim();
  if (!storeId || !storePassword) {
    throw new GatewayError("NOT_CONFIGURED", "SSLCommerz credentials are not configured");
  }
  return { storeId, storePassword };
}

async function call(url: string, init?: RequestInit): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "could not connect";
    throw new GatewayError("NETWORK", `SSLCommerz ${reason}`);
  }
  if (!res.ok) throw new GatewayError("NETWORK", `SSLCommerz answered HTTP ${res.status}`);
  try {
    const body = (await res.json()) as unknown;
    if (!body || typeof body !== "object") throw new Error("not an object");
    return body as Record<string, unknown>;
  } catch {
    throw new GatewayError("BAD_RESPONSE", "SSLCommerz returned an unreadable response");
  }
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? undefined : String(v));
const callbackUrl = (name: string) => `${env.SERVER_URL.replace(/\/+$/, "")}/api/payments/sslcommerz/${name}`;

export const sslcommerz = {
  isConfigured(): boolean {
    return Boolean(env.SSLCOMMERZ_STORE_ID?.trim() && env.SSLCOMMERZ_STORE_PASSWORD?.trim());
  },

  /** Creates a payment session. Returns the hosted payment page URL for the browser. */
  async initSession(input: InitSessionInput): Promise<{ gatewayUrl: string; sessionKey: string }> {
    const { storeId, storePassword } = credentials();
    const form = new URLSearchParams({
      store_id: storeId,
      store_passwd: storePassword,
      total_amount: input.totalAmount.toFixed(2),
      currency: "BDT",
      tran_id: input.tranId,
      success_url: callbackUrl("success"),
      fail_url: callbackUrl("fail"),
      cancel_url: callbackUrl("cancel"),
      cus_name: input.customer.name.slice(0, 50),
      cus_email: input.customer.email.slice(0, 50),
      cus_add1: input.customer.address.slice(0, 50),
      cus_city: input.customer.city.slice(0, 50),
      cus_postcode: "1000", // required by the API; we do not collect postcodes
      cus_country: "Bangladesh",
      cus_phone: input.customer.phone,
      shipping_method: "NO", // delivery is handled by the operator, not by SSLCommerz logistics
      num_of_item: "1",
      product_name: input.productName.slice(0, 255),
      product_category: input.productCategory.slice(0, 100),
      product_profile: "general",
      ...(input.valueA ? { value_a: input.valueA } : {}),
    });
    // IPN needs a public HTTPS URL (SSLCommerz server → our server); skipped for localhost.
    if (env.SERVER_URL.startsWith("https://")) form.set("ipn_url", callbackUrl("ipn"));

    const body = await call(`${HOST()}/gwprocess/v4/api.php`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
    });
    const gatewayUrl = str(body.GatewayPageURL);
    if (str(body.status) !== "SUCCESS" || !gatewayUrl) {
      // failedreason is SSLCommerz's own text (e.g. "Store Credential Error Or Store is De-active").
      throw new GatewayError("REJECTED", `SSLCommerz rejected the session: ${str(body.failedreason) || "no reason given"}`);
    }
    return { gatewayUrl, sessionKey: str(body.sessionkey) ?? "" };
  },

  /** Validation API: the ONLY source of truth for "this payment succeeded". */
  async validate(valId: string): Promise<GatewayTransaction> {
    const { storeId, storePassword } = credentials();
    const q = new URLSearchParams({ val_id: valId, store_id: storeId, store_passwd: storePassword, format: "json" });
    const body = await call(`${HOST()}/validator/api/validationserverAPI.php?${q}`);
    if (typeof body.status !== "string") throw new GatewayError("BAD_RESPONSE", "SSLCommerz validation response has no status");
    return body as unknown as GatewayTransaction;
  },

  /** Transaction query by our tran_id (used to reconcile when a callback was missed or unverifiable). */
  async queryByTranId(tranId: string): Promise<GatewayTransaction[]> {
    const { storeId, storePassword } = credentials();
    const q = new URLSearchParams({ tran_id: tranId, store_id: storeId, store_passwd: storePassword, format: "json" });
    const body = await call(`${HOST()}/validator/api/merchantTransIDvalidationAPI.php?${q}`);
    if (str(body.APIConnect) !== "DONE") throw new GatewayError("REJECTED", `SSLCommerz query failed: ${str(body.APIConnect) ?? "unknown"}`);
    return Array.isArray(body.element) ? (body.element as GatewayTransaction[]) : [];
  },
};
