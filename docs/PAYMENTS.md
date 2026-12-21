# Payments: orders + Stripe Checkout / SSLCommerz

How a pre-order becomes a paid order, what the server trusts, and how to configure and test it.
Code: `src/modules/order/*`, `src/modules/payment/*`, `src/lib/stripe.ts`, `src/lib/sslcommerz.ts`.
Decisions: ADR-036 – ADR-041 (SSLCommerz, settlement), ADR-052 – ADR-054 (Stripe).

**Two gateways, one settlement.** `PAYMENT_PROVIDER` picks the gateway for NEW orders (empty → `stripe` when
`STRIPE_SECRET_KEY` is set, otherwise `sslcommerz`). Each order stores its `gateway`, and is only ever settled by that
gateway. Both gateways end in the same code (`payment.settlement.ts`): one VALID payment per tranId, the atomic stock
decrement (Challenge 4) and the order change, in one transaction. Stripe is documented in §6; §1–§5 describe SSLCommerz
and the shared rules.

## 1. Setup (owner action)

The API starts without SSLCommerz credentials. Until they are set, `POST /api/orders` answers
**503 `PAYMENT_NOT_CONFIGURED`** and nothing else changes.

1. Create a **sandbox** store: https://developer.sslcommerz.com/registration/ (if the site does not load, try another
   network or later; their developer site is sometimes unreachable from some routes).
2. SSLCommerz emails a **Store ID** and a **Store Password** (API password). Sandbox stores are separate from live ones.
3. Put them in `krishihaat_server/.env` (never in the client, never committed):
   ```
   SSLCOMMERZ_STORE_ID=<Store ID from the email>
   SSLCOMMERZ_STORE_PASSWORD=<Store Password from the email>
   SSLCOMMERZ_IS_LIVE=false
   SERVER_URL=http://localhost:5000          # local; the deployed https URL in production
   CLIENT_URL=http://localhost:3000          # first value = where buyers land after paying
   ```
4. Restart `npm run dev`. Placing an order now returns a `gatewayUrl`.
5. In production (Vercel/Render) set the same variables with `SERVER_URL=https://<deployed server>`.
   The server refuses to start in production with a non-https `SERVER_URL`, because the callback URLs are built from it.

No URL has to be registered in the SSLCommerz panel: success / fail / cancel URLs are sent with every session.
IPN is sent automatically when `SERVER_URL` is https (SSLCommerz cannot reach `localhost`).

### Known limitation: the sandbox is not reachable from Vercel
On 2026-12-21 `sandbox.sslcommerz.com:443` timed out from all 25 test locations outside Bangladesh (US, Singapore and India
included), while it worked from Bangladesh and the live host `securepay.sslcommerz.com` answered from 22 of 25. On Vercel, `POST /api/orders`
therefore answers 502 `PAYMENT_GATEWAY_ERROR` (log: `SSLCommerz could not connect`). The deployed API uses
`PAYMENT_PROVIDER=stripe`; SSLCommerz sandbox runs locally with `PAYMENT_PROVIDER=sslcommerz` (ADR-057).

### Testing a sandbox transaction
1. Log in as a buyer, place an order (`POST /api/orders`, or the client checkout once it exists), open `gatewayUrl`.
2. Pay with an SSLCommerz test card (from their docs): VISA `4111111111111111`, Mastercard `5111111111111111`,
   AMEX `371111111111111`, CVV `111`. The docs list expiry `12/25`; if the gateway rejects a past date, use any future date.
   Mobile-banking OTP: `111111` or `123456`.
3. The browser comes back to `CLIENT_URL/payment/success?tranId=…`. Check: `GET /api/orders/my` shows `confirmed`/`paid`,
   the batch's `availableKg` dropped by the quantity, `GET /api/payments/my` has one `VALID` record.
4. Try **Cancel** on the gateway page → `/payment/cancel`, order `failed`, a `CANCELLED` record. A declined card → `/payment/fail`.
5. Local callbacks work because SSLCommerz redirects the *browser* (which can reach `localhost`).

## 2. Flow

```
Buyer ── POST /api/orders {batchId, quantityKg, deliveryAddress, buyerPhone?, deliveryDistrict?}
  1. buyer = DB user (verifyUser); 503 if SSLCommerz is not configured
  2. batch open, before harvest day, ≥ one minimum order left; minOrderKg ≤ qty ≤ availableKg (409/400)
  3. totalAmount = qty × pricePerKg + deliveryCharge  (server; 10 ≤ total ≤ 500,000 BDT or 400 AMOUNT_OUT_OF_RANGE)
  4. Order{ status: pending, paymentStatus: unpaid, tranId: KH<time><64-bit random> }   ← stock NOT reserved
  5. SSLCommerz session (total_amount, BDT, tran_id, cus_*, success/fail/cancel[/ipn] URLs, value_a = orderId)
       ✗ gateway down/rejected → order failed, 502 PAYMENT_GATEWAY_ERROR (buyer not charged)
  → 201 { orderId, tranId, totalAmount, gatewayUrl, order }       client: window.location = gatewayUrl

SSLCommerz ── POST /api/payments/sslcommerz/success {tran_id, val_id, …}   (also /ipn with status VALID)
  1. order by tran_id (unknown → /payment/fail); already settled → same result page (idempotent)
  2. Validation API (val_id). Unreachable / HTTP error / unreadable → NOTHING changes, → /payment/pending
  3. accept only if: status VALID|VALIDATED, tran_id = order.tranId, currency BDT, amount = order.totalAmount,
     value_a (if present) = order id.  Otherwise → order failed + FAILED record (reason kept), → /payment/fail
  4. ONE transaction:
       Payment.create(VALID)                       ← partial unique index: one VALID per tranId
       Batch.findOneAndUpdate({ _id, status:"open", availableKg:{ $gte: qty } }, { $inc:{ availableKg:-qty } })
       found → order confirmed + paid             → /payment/success
       null  → order cancelled + refund_pending   → /payment/sold-out   (VALID payment kept: the buyer paid)
       order must still be paymentStatus "unpaid", else the transaction aborts (someone else settled it)

SSLCommerz ── POST /fail | /cancel | /ipn (FAILED, CANCELLED, EXPIRED, UNATTEMPTED)
  1. order by tran_id; paid / refund_pending orders are never downgraded
  2. ask SSLCommerz by tran_id: if it shows a VALID payment, validate and settle it instead (out-of-order callbacks)
  3. ONE transaction: order pending → failed (paymentStatus stays unpaid) + FAILED / CANCELLED record
     (only when the order was pending, so a repeated callback writes nothing)
  → /payment/fail or /payment/cancel

Buyer ── POST /api/orders/by-tran/:tranId/verify-payment     (own order only)
  For a callback that was missed or could not be validated: query by tran_id → validate → settle.
```

Client result pages (to build in the client): `/payment/success`, `/payment/sold-out`, `/payment/fail`,
`/payment/cancel`, `/payment/pending`, each with `?tranId=`; they read `GET /api/orders/by-tran/:tranId`.

## 3. What is trusted

| Input | Trusted? | Why |
|---|---|---|
| Price, delivery charge, total, buyer name/email, status, tranId in `POST /orders` | **No**: strict body → 400 | Taken from the batch and the DB user |
| Anything posted to `/success`, `/fail`, `/cancel`, `/ipn` | **No** | Public form posts; only used to find the order and as hints |
| Validation API answer (`validationserverAPI.php`, our store credentials, server-to-server) | **Yes**, after matching tran_id, amount, currency, order id | The only proof of payment |
| Transaction query by tran_id (`merchantTransIDvalidationAPI.php`) | Only to find a `val_id`, which is then validated | Same rule for every path |

Forged callbacks: tranIds carry 64 random bits, so they cannot be guessed. Even with a real tranId, a forged success
fails validation (order `failed`, `FAILED` record). The buyer's real payment afterwards still settles the order,
because settlement only requires `paymentStatus: "unpaid"`.

## 4. States

| Event | order.status | order.paymentStatus | payments | stock |
|---|---|---|---|---|
| Order placed | pending | unpaid | – | – |
| Validated payment, stock available | confirmed | paid | VALID | −qty (atomic) |
| Validated payment, sold out / batch not open | cancelled | refund_pending | VALID (kept) | – |
| Validation rejected (forged, amount/currency/tran mismatch) | failed | unpaid | FAILED (+reason) | – |
| Fail / IPN FAILED / EXPIRED / UNATTEMPTED | failed | unpaid | FAILED | – |
| Cancel / IPN CANCELLED | failed | unpaid | CANCELLED | – |
| Gateway unreachable during validation | pending (unchanged) | unpaid | – | – |
| Session could not be created | failed | unpaid | – (no gateway transaction) | – |

An operator cancelling an open batch moves its confirmed orders to cancelled / `refund_pending` too (ADR-043); payment records stay VALID. Refunds for `refund_pending` are made by the admin in the SSLCommerz merchant panel (out of scope for the API). Revenue figures exclude refund-pending money (ADR-042).

## 5. Reliability guarantees (tested)

- **No overselling (Challenge 4):** the only stock write is the conditional `$inc` above; 30 buyers paying for the last
  100 kg at the same moment → exactly 10 confirmed, 20 refund_pending, `availableKg` 0, never negative.
- **No double settlement:** 20 simultaneous success + IPN callbacks for one payment → one VALID record, one decrement.
  Guards: partial unique index `uniq_valid_payment_per_tran`, the `paymentStatus: "unpaid"` condition, the transaction.
- **No duplicate FAILED/CANCELLED records:** written only together with the pending → failed change.
- **Network failures:** every gateway call has a 15 s timeout; a failed validation call changes nothing.
- **Secrets:** credentials only in `env.ts`; never logged, returned or sent to the client.

Tests: the Segment 8 suite runs the real app and the real SSLCommerz client against a fake gateway at the network
boundary (`fetch` to `sandbox.sslcommerz.com`), see `docs/PROGRESS.md`.

## 6. Stripe Checkout (test mode)

Since 2026-12-18 the owner uses Stripe while the SSLCommerz sandbox is unavailable (ADR-052). The buyer pays on Stripe's
hosted Checkout page; the client only follows the `gatewayUrl` the server returns, exactly as with SSLCommerz.

### 6.1 Setup (owner action)
1. Sign in at https://dashboard.stripe.com and switch on **Test mode** (no business activation is needed for test mode).
2. **Developers → API keys** (https://dashboard.stripe.com/test/apikeys): copy the **Secret key** (`sk_test_…`).
   The publishable key (`pk_test_…`) is not needed: Checkout is a redirect, the browser never talks to Stripe's API.
3. Put it in `krishihaat_server/.env` (never in the client, never committed):
   ```
   STRIPE_SECRET_KEY=sk_test_...
   PAYMENT_PROVIDER=stripe            # optional; empty already means stripe when the key is set
   SERVER_URL=http://localhost:5000   # Stripe sends the browser back to SERVER_URL/api/payments/stripe/*
   ```
4. Restart `npm run dev`. `POST /api/orders` now returns a `https://checkout.stripe.com/...` `gatewayUrl`.
5. **Webhook (recommended, required in production).** It settles orders whose buyer closed the tab after paying.
   - Deployed: **Developers → Webhooks → Add endpoint** (https://dashboard.stripe.com/test/webhooks), URL
     `https://<deployed server>/api/payments/stripe/webhook`, events `checkout.session.completed`,
     `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`.
     Copy its **Signing secret** (`whsec_…`) into `STRIPE_WEBHOOK_SECRET`.
   - Local: install the Stripe CLI, run `stripe login`, then
     `stripe listen --forward-to localhost:5000/api/payments/stripe/webhook`; it prints a `whsec_…` for this session.
   - Without `STRIPE_WEBHOOK_SECRET` the webhook answers 503 and the redirect flow still works.

No return URL is registered in the dashboard: success and cancel URLs are sent with every Checkout Session.

### 6.2 Flow
1. `POST /orders` (gateway `stripe`): server computes the total, creates the pending order, then creates a Checkout Session:
   one line item for the whole order, `currency: bdt`, `unit_amount = total × 100` (paisa), `client_reference_id` and
   `metadata` = order id + tranId, `customer_email`, `expires_at` = 31 min, idempotency key `kh-checkout-<tranId>`.
   The session id is stored on the order (`gatewaySessionId`). Stripe failure → the order is closed as failed and the API
   answers 502 `PAYMENT_GATEWAY_ERROR`; Stripe's own minimum/maximum amount → 400 `AMOUNT_OUT_OF_RANGE`.
2. Paid → Stripe redirects the browser to `GET /api/payments/stripe/success?tranId=…`.
   Back without paying → `GET /api/payments/stripe/cancel?tranId=…`.
3. Webhook `POST /api/payments/stripe/webhook` (raw body, signature checked with `STRIPE_WEBHOOK_SECRET`).
4. Every path re-reads the session **from Stripe by the stored session id** and then:
   - `payment_status = paid` and session id, tranId, order id (`metadata` + `client_reference_id`), `BDT` and the amount
     in paisa all match → settle (shared settlement; the VALID payment stores the PaymentIntent id as `valId`, the charge
     id as `bankTranId`, the card brand as `cardType`);
   - paid but anything mismatches → FAILED record with the reason, no stock change;
   - cancel redirect with the session still open → the server **expires** the session at Stripe, re-reads it (the buyer may
     have paid a moment before) and records CANCELLED only if it is still unpaid;
   - session `expired` (31 min passed) → FAILED record "expired";
   - still open, or an async payment processing → nothing changes (`/payment/pending`).
5. Stripe unreachable → nothing changes (`/payment/pending`); the webhook or the buyer's **Check payment**
   (`verify-payment`, which re-reads the session) settles it later.

### 6.3 What is trusted
Nothing in the redirect URL or the webhook payload decides anything: the URL only says which order to look at, and the
webhook payload is used only after its signature checks out, and even then the session is re-read from Stripe.
SSLCommerz callbacks never change a Stripe order (and the other way round).

### 6.4 Testing in test mode
1. Log in as a buyer, reserve kilos on a batch, you land on Stripe Checkout.
2. Card `4242 4242 4242 4242`, any future expiry, any CVC, any postcode → `/payment/success`, order `confirmed`/`paid`,
   stock reduced once, one `VALID` payment with `gateway: "stripe"`.
3. Card `4000 0000 0000 0002` (declined): Stripe shows the error on its own page and nothing changes until the buyer
   pays or leaves. Press the back arrow on Checkout → `/payment/cancel`, a `CANCELLED` record.
4. With `stripe listen` running, close the tab right after paying: the webhook settles the order.
5. Verified 2026-12-18 with a fake Stripe API (29 checks: create, redirect before/after payment, idempotent repeat +
   webhook, bad/missing signature, amount tampering, cancel, cancel racing a payment, SSLCommerz callback on a Stripe
   order, reconcile, expiry, amount limit, unknown tranId) and the real SDK's error mapping. **Not yet verified against
   real Stripe test mode: needs the owner's `sk_test_` key.**

