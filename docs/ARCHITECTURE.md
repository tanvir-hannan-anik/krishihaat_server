# KrishiHaat Server: Architecture

> Status: **foundation implemented** (Segment 3): config, DB connection, error pipeline, validation, the 5 models and the rule helpers. Auth and feature routes come next. Update this file whenever the structure changes. Database details: [DATABASE.md](DATABASE.md).

## 1. System context

```
                         ┌───────────────────────────── Vercel ─────────────────────────────┐
 Browser ──HTTPS──▶ Next.js client (krishihaat)                                             │
   │                 ├─ pages / RSC  ──fetch (public data)────────────────┐                 │
   │                 └─ rewrite /api/auth/*  ──proxy (first-party cookie)─┤                 │
   │                                                                      ▼                 │
   └──── Bearer JWT (axios, CORS) ───────────────────────────────▶ Express API (this repo)  │
                                                                   ├─ /api/auth/*  BetterAuth
 SSLCommerz gateway ──form POST success/fail/cancel──────────────▶├─ /api/payments/sslcommerz/*
                                                                   └─ /api/*       feature modules
                         └──────────────────────────────────────────────────┬───────────────┘
                                                                            │
                     MongoDB Atlas (one database) ◀─────────────────────────┤
                     Google Gemini API            ◀─────────────────────────┤  (key server-only)
                     SSLCommerz init + validation ◀─────────────────────────┘
```

There are two deployable apps and one database. No microservices, queues or extra stores.

## 2. Runtime and tooling

| Concern | Choice | Why |
|---|---|---|
| Runtime | Node ≥ 20.9 (local: 22.x) | Matches Vercel and Next 16 |
| Module system | **ESM** (`"type": "module"`) | BetterAuth does not support CommonJS (official Express docs) |
| Language | TypeScript 5.9, `moduleResolution: "bundler"` | Typed models and DTOs. Relative imports use explicit **`.js` suffixes** so the code also runs under plain Node ESM (Vercel), not only bundlers |
| Dev runner | `tsx watch src/server.ts` | Fast and ESM-native |
| Build | `tsup` → `dist/` (for non-Vercel hosts); Vercel compiles `api/index.ts` itself | |
| HTTP | Express 5 | Async errors propagate to the error middleware natively |
| ODM | Mongoose 9 (driver `mongodb` 7.9) | Shares one MongoClient with the BetterAuth adapter |
| Auth | `better-auth` + `@better-auth/mongo-adapter` + `jwt` plugin | See §5 |
| JWT verify | `jose` (`createRemoteJWKSet`, `jwtVerify`) | The pattern the BetterAuth JWT docs show |
| Validation | `zod` | Validates request DTOs and env |
| Security | `helmet`, `cors`, `express-rate-limit` | |
| Payment | `sslcommerz-lts` (sandbox) | |
| AI | `@google/genai` | Check the current model id at implementation time |

## 3. Folder structure

```
krishihaat_server/
├─ api/
│  └─ index.ts                 # Vercel serverless entry: `export default app`
├─ src/
│  ├─ app.ts                   # builds the Express app (middleware order in §4)
│  ├─ server.ts                # local / long-running entry: connect DB, app.listen
│  ├─ config/
│  │  ├─ env.ts                # zod-validated process.env, the single source of config
│  │  └─ db.ts                 # cached mongoose.connect (serverless-safe)
│  ├─ lib/
│  │  ├─ auth.ts               # betterAuth({...}) instance, the only place BetterAuth is configured
│  │  ├─ jwks.ts               # jose remote JWKS + verifyAccessToken()
│  │  ├─ sslcommerz.ts         # SSLCommerz client (init, validate)
│  │  ├─ stripe.ts             # Stripe Checkout client (session create/retrieve/expire, webhook signature)
│  │  └─ gemini.ts             # Gemini REST client (fetch): model fallback chain, timeouts, typed errors
│  ├─ middlewares/             (✅ = built in Segment 3)
│  │  ├─ verifyToken.ts        # 401 on missing/invalid Bearer; sets req.user = { id, email }
│  │  ├─ verifyRole.ts         # verifyUser / verifyOperator / verifyAdmin / requireVerifiedOperator (DB lookup → 403)
│  │  ├─ validateRequest.ts    # ✅ zod schemas for body/query/params → 400 VALIDATION_ERROR
│  │  ├─ objectIdParam.ts      # ✅ objectId() zod helper + idParam
│  │  ├─ requireDB.ts          # ✅ awaits the cached connection before /api routes (serverless-safe)
│  │  ├─ rateLimiters.ts       # aiLimiter, authLimiter
│  │  ├─ notFound.ts           # ✅ 404 for unknown routes
│  │  └─ errorHandler.ts       # ✅ the only place error responses are formatted
│  ├─ modules/
│  │  ├─ registry.ts           # ✅ imports all 5 models (APP_MODELS), used by app + scripts
│  │  ├─ auth/
│  │  │  ├─ auth.routes.ts     # mounts toNodeHandler(auth) on /api/auth/*splat
│  │  │  └─ auth.hooks.ts      # databaseHooks: role sanitiser, field guards
│  │  ├─ user/                 # users (= BetterAuth `user` collection)
│  │  │  ├─ user.model.ts      # ✅ Mongoose model, { collection: "user" }
│  │  │  ├─ user.constants.ts  # ✅ USER_ADDITIONAL_FIELDS shared with the BetterAuth config
│  │  │  ├─ user.service.ts · user.controller.ts · user.routes.ts · user.validation.ts
│  │  ├─ crop/                 # crop.model ✅ · .service · .controller · .routes · .validation
│  │  ├─ batch/                # batch.model ✅ · batch.rules ✅ (create/owner/edit/status machine) · .service · .controller · .routes · .validation
│  │  ├─ order/                # order.model ✅ · order.rules ✅ (orderable, quantity, total) · .service · .controller · .routes · .validation
│  │  ├─ payment/              # payment.model ✅ · .service (init, validate, settle) · .controller (gateway callbacks) · .routes
│  │  ├─ ai/                   # ai.service (snapshot, prompt, [#n] references) · .rateLimit · .controller · .routes · .validation   (no model)
│  │  └─ admin/                # admin.service (aggregations, verify) · .controller · .routes       (no model)
│  ├─ routes/
│  │  └─ index.ts              # ✅ mounts every module router under /api (behind requireDB)
│  ├─ utils/
│  │  ├─ ApiError.ts           # ✅ ApiError(statusCode, errorCode, message, errors?) + helpers
│  │  ├─ sendResponse.ts       # ✅ success envelope helper
│  │  ├─ dates.ts              # ✅ Asia/Dhaka harvest-day logic
│  │  ├─ validators.ts         # ✅ wholeNumber, httpUrl, BD phone, email
│  │  ├─ escapeRegex.ts        # ✅
│  │  └─ tranId.ts · pagination.ts
│  ├─ constants/
│  │  ├─ districts.ts          # ✅ 64 districts by division
│  │  └─ enums.ts              # ✅ ROLES, CROP_CATEGORIES, BATCH_STATUS, ORDER_STATUS, PAYMENT_STATUS, TRANSACTION_STATUS
│  ├─ types/
│  │  └─ express.d.ts          # augments Request with user
│  └─ scripts/
│     ├─ db-check.ts           # ✅ connect, create missing indexes (never drops), report
│     ├─ promote-admin.ts      # npm run admin:promote -- <email>
│     ├─ seed-data.ts          # demo accounts, crops, batches, orders (plain data)
│     └─ seed.ts               # idempotent seed (§9)
├─ docs/                       # PRD, ARCHITECTURE, API, CONVENTIONS, DECISIONS, PROGRESS
├─ CLAUDE.md                   # agent working context
├─ .env.example
├─ vercel.json
├─ tsconfig.json · package.json · README.md
```

**Module rule (Module 57 pattern):** a module's routes only call its controller. The controller handles HTTP only: parse, call the service, `sendResponse`. The service holds all business rules and DB access. Models are only imported by services. A service may import another module's model only for reading or for an explicit cascade, such as batch status → orders.

## 4. Request pipeline (`src/app.ts`)

Order matters:

1. `app.set("trust proxy", 1)` (Vercel sits behind a proxy, which rate-limit needs)
2. `helmet()`
3. `cors({ origin: env.CORS_ORIGINS, credentials: true })`
4. **`app.all("/api/auth/*splat", toNodeHandler(auth))`**, mounted **before** `express.json()`. BetterAuth reads the raw body itself (official docs).
5. `express.json({ limit: "100kb" })`, plus `express.urlencoded({ extended: true })` because SSLCommerz posts form data
6. `GET /` (banner) and `GET /api/health` → `{ data: { status, database: "up"|"down", uptime } }`; 503 when the DB is down, with no connection details
7. `app.use("/api", routes)`: the router runs `requireDB` first
8. `notFound` → `errorHandler`

`db.ts` caches the connection promise on `globalThis` so warm serverless invocations reuse it. `auth.ts` awaits the connection at module top level (ESM top-level await) and passes `mongoose.connection.db` plus `mongoose.connection.getClient()` to `mongodbAdapter`. That gives one connection pool, and transactions work because Atlas is a replica set.

## 5. Authentication and authorization

### 5.1 Where BetterAuth lives
BetterAuth runs **inside this Express server**. All auth secrets (BetterAuth secret, Google OAuth) stay server-side, and `modules/auth` owns them.

### 5.2 Why the client reaches it through a rewrite
The client (Vercel domain A) and the server (domain B) are different sites. A session cookie set by domain B is a third-party cookie for domain A:
- Safari/ITP blocks it.
- Next.js `proxy.ts` and server components on domain A can never see it.

That would break "a logged-in user must not be redirected to Login on reload". The BetterAuth cookie docs recommend a reverse proxy for this case. So:

- The client's `next.config.ts` rewrites `/api/auth/:path*` → `${API_URL}/api/auth/:path*`.
- The browser only talks to its own origin for auth, so cookies are **first-party on the client domain**.
- `betterAuth({ baseURL: env.BETTER_AUTH_URL })` uses the **client's public origin**, so OAuth callback URLs, cookie scope and the JWT issuer/audience all match the origin the browser sees.
- Google redirect URI: `https://<client>/api/auth/callback/google`.
- `trustedOrigins` = the client origins (local + production).

> ✅ Verified in Segment 4 (local, `next start` + Express): sign-up/sign-in through the rewrite sets the `better-auth.session_token` cookie (HttpOnly, SameSite=Lax) on the client origin; `/api/auth/token` and `get-session` work through it; the Google start URL carries `redirect_uri = <client>/api/auth/callback/google`. Still to confirm on Vercel (Segment 19). Fallback if the hosted rewrite fails: a shared parent domain with `crossSubDomainCookies` (needs a custom domain).

### 5.3 JWT for the Express API (Challenge 2)
BetterAuth does **not** give a Bearer token for custom APIs on its own. The `jwt()` plugin must be enabled explicitly:

```ts
jwt({
  jwt: {
    issuer: env.BETTER_AUTH_URL,
    audience: env.BETTER_AUTH_URL,
    expirationTime: "15m",                       // documented default
    definePayload: ({ user }) => ({ id: user.id, email: user.email, role: user.role }),
  },
})
```

- Defaults (from the docs): EdDSA/Ed25519 keys, stored in a `jwks` collection (an auth collection that doesn't count toward the 5), served at `/api/auth/jwks`.
- **Client:** after login, `authClient.token()` (jwtClient plugin) returns `{ token }`. The axios interceptor caches it until about 60 s before `exp` and sends `Authorization: Bearer <token>`.
- **Server, `verifyToken`** (`middlewares/verifyToken.ts`): calls the jwt plugin's server-only endpoint `auth.api.verifyJWT({ body: { token } })` (BetterAuth 1.7.30). It verifies **in-process** against the keys in the `jwks` collection and checks `iss`/`aud`, so there is no HTTP self-fetch of `/api/auth/jwks` (this resolves the Segment 5 cold-start risk). The endpoint isn't in `auth.api`'s public types, so it is called through a narrow cast. On success: `req.user = { id: sub, email, role }`. Missing, expired, tampered or wrong-issuer tokens → **401 UNAUTHORIZED**.
- **Role middlewares** (`middlewares/verifyRole.ts`): load the caller by the token's subject (`req.user.id`) and require the stored email to still match; a deleted account → **401**. Role and `isVerified` come from that DB record only; the token's `role` claim is never used for a decision, so an admin's verify/unverify or a role change applies on the next request even with an unexpired token. Wrong role → **403 FORBIDDEN**. `requireVerifiedOperator` re-checks role = operator and `isVerified === true` → **403 OPERATOR_NOT_VERIFIED**. `verifyVerifiedOperator` = `[verifyOperator, requireVerifiedOperator]`.
- **Guard order** on every route: `verifyToken` (401) → role (403) → verified (403) → param shape (400) → ownership (404/403) → handler.
- **Ownership:** buyer reads filter by `req.user.email` (`/orders/my`, `/payments/my`, `/orders/by-tran/:tranId`, where another buyer's tranId answers 404 like a missing one). Operator batch routes run `requireBatchOwner` (`modules/batch/batch.guards.ts`): missing batch → 404, someone else's → 403. Emails, roles or flags in the body, query, URL or headers are never read for identity.
- **Placeholders:** routes whose business logic lands in a later segment are mounted with their final guards and end in `notImplemented()` → **501 NOT_IMPLEMENTED**, so the authorization contract is testable now.
- **Admins** are never created by sign-up or Google. The owner registers the account, then runs `npm run admin:promote -- <email>` against the target DB (ADR-024).

- **How the client gets and sends the token:**
  1. The browser holds only the HttpOnly session cookie (first-party on the client origin).
  2. Before a protected call, `lib/api/token.ts` calls `authClient.token()` → `GET <client>/api/auth/token` (rewritten here) → `{ token }`, a 15-minute EdDSA JWT. It is kept **in memory only** (never localStorage) and refreshed 60 s before `exp`.
  3. axios sends `Authorization: Bearer <token>` to `${NEXT_PUBLIC_API_URL}/api/...` (CORS allows only `CLIENT_URL`, with `Authorization` in the allowed headers).
  4. On a 401 the client drops the token, fetches a new one once and retries once.

### 5.4 Role selection without privilege escalation
BetterAuth docs: `input: false` blocks a field on **both** create and update. `role` must be selectable at sign-up (user/operator), so:

| Field | `input` | Protection |
|---|---|---|
| `role` | `true` | `hooks.before` on `/sign-up/email` rewrites it to `"operator"` or `"user"`; `databaseHooks.user.create.before` forces it again (and to `"user"` for every non-email path, e.g. Google). `/update-user` with `role` → **403** |
| `isVerified` | `false` | Always `false` at creation (create hook); only the admin service changes it, through Mongoose |
| `phone`, `district`, `address`, `farmName` | `true` | zod-checked in the create/update hooks; `farmName` is required when role = operator |

Google sign-ups pass through the same create hook, so they become `user`.

**Why reject instead of strip (found by testing, Segment 4):** BetterAuth merges hook results into the original data. A request hook's `{ context: { body } }` is merged with `defu` (null/undefined values are ignored), and a database hook's `{ data }` is spread over the original (`{ ...user, ...data }`). Deleting a key in either hook therefore has **no effect**. Protected fields are always **overwritten** (create) or the request is **rejected with 403** (update). `email`/`emailVerified` are rejected on `/update-user` too. Inside a before-hook the session isn't loaded yet, so the farmName-only-for-operators check uses `getSessionFromCtx(ctx)`.

**Other auth settings** (`src/lib/auth.ts`): `minPasswordLength: 6` (BetterAuth's default is 8) plus uppercase/lowercase rules in zod; sessions last 7 days, refreshed daily (`updateAge`); `autoSignIn` after sign-up; Google `prompt: "select_account"`; account linking trusts Google; rate limits in production (sign-in 10/min, sign-up 5/min per IP via `x-forwarded-for`); `trustedOrigins = CLIENT_URL` (untrusted Origin → 403). Google is only registered when both Google env vars exist.

### 5.5 Protected route matrix (spec table plus routes the pages need)
See [API.md](API.md). Public: `GET /api/batches`, `GET /api/batches/:id`, `GET /api/crops`, `GET /api/health`, plus the SSLCommerz callbacks, which are authenticated by server-side validation instead of a token.

## 6. Data architecture

One database, **6 application collections**:

| Collection | Module | Key indexes |
|---|---|---|
| `user` (BetterAuth core = "users") | user | `email` unique (adapter), `role`, `role+isVerified` |
| `crops` | crop | `name` unique, `isActive` |
| `batches` | batch | `{status, createdAt}`, `{status, category, district}`, `{operatorEmail, createdAt}`, `cropId` |
| `orders` | order | `tranId` unique, `{buyerEmail, createdAt}`, `{batchId, status}`, `operatorEmail` |
| `payments` | payment | `{tranId}`, **partial unique `{tranId}` where `status: "VALID"`** (idempotency), `buyerEmail`, `{operatorEmail, status}` |
| `photos` (uploaded images, ADR-055) | photo | `ownerId` |

BetterAuth-managed collections (not counted): `session`, `account`, `verification`, `jwks`.

- The fields are exactly as the spec defines them (see PRD §4). Denormalised copies (cropName, farmName, buyer info, prices) are written at creation and never re-synced; they are historical snapshots.
- `User` Mongoose model: maps the BetterAuth fields read-only, except `isVerified`, which only the admin service writes. It never writes `role`, the password or sessions.

## 7. Critical business flows

### 7.1 Batch status machine (`batch.service.changeStatus`)
Allowed: `open→dispatched`, `open→cancelled`, `dispatched→delivered`. All other transitions → 409 `INVALID_STATUS_TRANSITION`.
It runs in a transaction:
1. `findOneAndUpdate({ _id, operatorEmail, status: from }, { status: to })`. If this returns null, the batch was not found, is not owned by the caller, or changed concurrently.
2. Cascade orders with `Order.updateMany`:
   - dispatched: confirmed → dispatched
   - delivered: dispatched → delivered
   - cancelled: confirmed → `cancelled` + `refund_pending`; pending → `cancelled` (stays unpaid)

### 7.2 Pre-order and payment
Implemented in Segment 8; Stripe Checkout added as a second gateway in Segment 14 (`PAYMENT_PROVIDER`, ADR-052–054). Both gateways settle through `modules/payment/payment.settlement.ts`; the Stripe webhook is mounted in `app.ts` with `express.raw` before `express.json`. **[PAYMENTS.md](PAYMENTS.md) is the authoritative description** (setup, trust model, states, recovery); the sketch below is the original plan.
```
POST /api/orders ──▶ validate rules (open, harvestDate ≥ today, integer qty, min ≤ qty ≤ availableKg)
                 ──▶ totalAmount = qty*pricePerKg + deliveryCharge   (server)
                 ──▶ Order{pending, unpaid, tranId=KH-<ts>-<rand>}
                 ──▶ sslcommerz.init({ total_amount, currency:"BDT", tran_id, cus_*, success/fail/cancel_url = SERVER_URL/... })
                 ◀── { gatewayUrl }   (client does window.location = gatewayUrl)

SSLCommerz ──POST /api/payments/sslcommerz/success {tran_id, val_id,...}
   1. order = findOne({ tranId }); missing → redirect /payment/fail
   2. if order.status !== "pending" → already settled → 303 to the result page (idempotent)
   3. v = sslcommerz.validate({ val_id }); require v.status ∈ {VALID, VALIDATED}, v.tran_id === tranId,
      Number(v.amount) === order.totalAmount, v.currency === "BDT"
      ✗ → order failed, Payment{FAILED}, 303 /payment/fail
   4. transaction:
        Payment.create({VALID, valId, cardType,...})        ← partial-unique index stops double settlement
        updated = Batch.findOneAndUpdate({ _id, status:"open", availableKg:{ $gte: qty } },
                                         { $inc:{ availableKg: -qty } }, { new:true })   ← Challenge 4
        updated ? order → confirmed/paid : order → cancelled/refund_pending
   5. 303 → CLIENT_URL/payment/success?tranId=…   (the page reads the order and shows the refund-pending variant)

/fail   → order failed (only if pending), Payment{FAILED},    303 /payment/fail?tranId=…
/cancel → order failed (only if pending), Payment{CANCELLED}, 303 /payment/cancel?tranId=…
```
Callbacks never trust the posted status or amount; only the Validation API result counts.

### 7.3 Aggregations (Module 60)
- Operator stats: `$match { operatorEmail }` on batches and on payments `{ status: "VALID" }` → `$group/$sum`.
- Admin stats: `$facet`/`$group` counts on users, batches and VALID payments.
- Chart: revenue by crop category, built from VALID payments joined to batches (`$lookup`) or from `cropName` → category. Final choice is in Segment 15.
- Buyer stats: `$match { buyerEmail }` on orders → `$group`.

## 8. Errors and responses
Defined in [CONVENTIONS.md](CONVENTIONS.md#api-responses). Only `errorHandler` formats errors:
- `ApiError` → its status and code.
- `ZodError` → 400 `VALIDATION_ERROR` with `errors[]`.
- Mongoose `ValidationError` → 400 `VALIDATION_ERROR` with `errors[]`.
- Mongoose `CastError` → 400 `INVALID_ID`.
- Malformed JSON → 400 `INVALID_JSON`; body > 100 kb → 413 `PAYLOAD_TOO_LARGE`.
- Duplicate key `11000` → 409 `DUPLICATE` (field names only, never the values).
- Mongo server-selection or network failure → 503 `SERVICE_UNAVAILABLE` (logged as a one-line warning).
- Anything else → 500 `INTERNAL_ERROR`, logged in full on the server. The stack is attached to 5xx responses outside production only.

## 9. Seeding
`npm run seed` (`src/scripts/seed.ts`, data in `seed-data.ts`). Every record is **created only if it is missing**, so the script can be run any number of times (ADR-046):
1. **Accounts** go through `auth.api.signUpEmail` in-process, so passwords are hashed by BetterAuth itself; role and `isVerified` are then set with Mongoose. `SEED_ADMIN_EMAIL` (admin), 2 verified operators, 1 unverified operator, 2 buyers (e-mails on `example.com`). An existing account keeps its password (ADR-047).
2. **10 crops** in all 6 categories (matched by name, case-insensitive), one of them deactivated.
3. **35 batches** (matched by operator + title; 31 open, so `/batches` has 4 pages of 9): open, sold out (0 kg left; and less than one minimum order left), dispatched, delivered, cancelled. Each batch with its orders and payments is written in **one transaction**, and stock is reduced with the same conditional `$inc` as a real payment, so `availableKg = totalKg − paid kg` always holds.
4. **Orders and payments:** paid orders with `VALID` records, a cancelled batch whose paid order is `refund_pending` (VALID record kept), one FAILED and one CANCELLED attempt. All are flagged `isDemo: true`, tranIds start with `SEED-`, valIds with `SEED-DEMO-`, `gatewayStatus` is `SEED_DEMO`: they can never be taken for SSLCommerz transactions.
5. **Images** are the client's own `/photos/*.jpg`, addressed through `CLIENT_URL`.

Passwords come only from `SEED_*` env vars; the script prints e-mails and counts, never passwords. With `NODE_ENV=production` it requires `--yes`. Verified (Segment 10): a second run creates nothing and leaves stock unchanged; every reference and total is consistent.

## 9a. Harvest Assistant (Gemini)
`POST /api/ai/assistant` (buyers only), `modules/ai` + `lib/gemini.ts` (ADR-048 to ADR-050):
1. Guards: `verifyToken` → `verifyUser` → strict body validation → per-buyer rate limits (6/min, 50/day).
2. **Snapshot from MongoDB** for every question: active crops; open, orderable batches (before harvest day, at least one minimum order left) grouped by crop (price range, kg, districts); up to 30 batches, those matching a district / category / crop named in the question first. Each batch gets a short reference `[#n]`.
3. **Prompt:** a fixed system instruction (scope, rules, ordering process, never claim to order or pay) + the last ≤ 8 chat turns + snapshot and question. Typed e-mails / phone numbers are redacted; nothing about the buyer is sent.
4. **Gemini** (`gemini-2.5-flash` by default, thinking level low) with fallbacks to `gemini-flash-latest` and `gemini-flash-lite-latest` on overload, timeout or quota, inside a 55 s budget.
5. **Answer:** the server replaces each `[#n]` with the real batch (returned as `batches[]` cards built from the snapshot) and drops any reference it did not issue, so ids, prices and stock shown to the buyer always come from the database.
6. Failures: Gemini quota → 429 `AI_RATE_LIMITED`; overload / network / bad answer / missing key → 503 `AI_UNAVAILABLE`; safety block → 200 with a polite refusal. Logs carry the error kind only, never the question or the key.

## 10. Environments
| | Development | Production |
|---|---|---|
| Server URL | `http://localhost:5000` | Vercel project URL (D4 pending); must be https and not localhost (checked at startup) |
| Client URL / `BETTER_AUTH_URL` | `http://localhost:3000` | client Vercel URL; https and not localhost (checked at startup) |
| Cookies | non-secure | `__Secure-` prefix (BetterAuth automatic with an https baseURL) |
| SSLCommerz | sandbox | sandbox (assignment) |
| CORS | `http://localhost:3000` | client production origin(s) only |
| Errors | include the stack | no stack |

## 11. Deployment
- **Server:** Vercel project `krishihaat-server`. `api/index.ts` exports the app, and `vercel.json` rewrites `/(.*)` → `/api`. All env vars are set in the Vercel dashboard.
- **Atlas:** network access `0.0.0.0/0` (Vercel has dynamic IPs), with a database user that only has access to the app database.
- **SSLCommerz sandbox:** callback URLs = `https://<server>/api/payments/sslcommerz/{success|fail|cancel}`.
- **Google console:** JS origin = client URL; redirect = `https://<client>/api/auth/callback/google` (+ localhost).
- **Post-deploy smoke test:** `/api/health`, `/api/auth/ok`, `/api/auth/jwks`, `GET /api/batches`, a full sandbox payment.
