<div align="center">

# 🧺 KrishiHaat Server

**REST API for KrishiHaat: a farm-to-home harvest pre-order platform for Bangladesh**

Buyers pre-order this season's harvest by the kilo, straight from verified farmer groups, and pay before it is picked.

![Node](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![BetterAuth](https://img.shields.io/badge/Auth-BetterAuth%20%2B%20JWT-20583C)
![Stripe](https://img.shields.io/badge/Payments-Stripe%20test%20mode-635BFF?logo=stripe&logoColor=white)
![Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?logo=googlegemini&logoColor=white)

[Client repo](https://github.com/tanvir-hannan-anik/krishihaat) · [API reference](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) · [Payments](docs/PAYMENTS.md) · [Postman collection](docs/postman/README.md)

</div>

> **Live API:** https://krishihaatserver.vercel.app · Site: https://krishihaatz.vercel.app

---

## Contents
[Purpose](#-purpose) · [Links](#-links) · [Features](#-key-features) · [Setup](#-getting-started) · [Environment variables](#-environment-variables) · [API](#-api-overview) · [Data model](#-data-model) · [Auth](#-authentication-and-authorization) · [Payments](#-payment-workflow-stripe-checkout) · [AI assistant](#-ai-harvest-assistant-gemini) · [Seed data](#-seed-data) · [Testing](#-testing) · [Deployment](#-deployment)

## 📌 Purpose
In Bangladesh, mangoes, litchis, aromatic rice, honey and river fish pass through 3–4 middlemen before they reach a city buyer. KrishiHaat replaces that chain with **pre-orders**:
- The farmer group knows the demand and is paid before harvest.
- The buyer gets traceable, fresh produce at a fair price.

This repository is the **backend**: authentication, business rules, payments, analytics and the AI assistant. The Next.js client lives in its own repository.

## 🔗 Links
| | |
|---|---|
| Live site | https://krishihaatz.vercel.app |
| Live API | https://krishihaatserver.vercel.app |
| Client repository | https://github.com/tanvir-hannan-anik/krishihaat |
| Server repository | https://github.com/tanvir-hannan-anik/krishihaat_server |

### Test accounts
Created by `npm run seed` (see [Seed data](#-seed-data)). These are the accounts on the live site:

| Role | Email | Password |
|---|---|---|
| Admin | `tanvir.tech.ai@gmail.com` | `Krishi2026` |
| Operator (verified) | `karim.operator@example.com` · `nasrin.operator@example.com` | `Krishi2027` |
| Operator (waiting for verification) | `jamal.operator@example.com` | `Krishi2027` |
| User (buyer) | `rafi.buyer@example.com` · `mitu.buyer@example.com` | `Krishi2028` |

Stripe runs in test mode: card `4242 4242 4242 4242`, any future expiry, any CVC.

## ✨ Key features
- **Three roles** (buyer, operator, admin) enforced on the server by `verifyToken`, `verifyUser`, `verifyOperator`, `verifyAdmin` and a verified-operator check. Roles and verification are always read from the database, never from the request.
- **BetterAuth** email/password and Google login with custom profile fields; its **JWT plugin** issues the Bearer tokens that protect the REST API.
- **Operator verification:** only admin-verified farmer groups can create and manage harvest batches.
- **Harvest batch lifecycle:** `open → dispatched → delivered`, or `open → cancelled`. Orders follow automatically; paid orders become *refund pending* on cancellation.
- **Stripe Checkout payments (test mode):** server-side pricing, every return checked with Stripe before stock moves, optional signed webhook, idempotent confirmation. The older SSLCommerz gateway is still in the code (`PAYMENT_PROVIDER=sslcommerz`).
- **No overselling:** one atomic conditional `findOneAndUpdate` keeps `availableKg` from going below zero even when many buyers pay for the last kilo at the same moment.
- **Server-side search, filters, sorting and pagination** for harvest batches, backed by measured MongoDB indexes.
- **Analytics** with MongoDB aggregation pipelines for the operator and admin dashboards, including two chart datasets.
- **Moyna, the AI Harvest Assistant** (Google Gemini): answers buyers using the platform's real crops and open batches. The API key never leaves the server.

## 🚀 Getting started
**Prerequisites:** Node.js ≥ 20.9 and a MongoDB Atlas cluster (or any MongoDB **replica set**: payments use transactions). Optional: a Stripe test-mode account, a Google OAuth client, a Gemini API key. Without them the related feature answers a clear 503 and everything else works.

```bash
git clone https://github.com/tanvir-hannan-anik/krishihaat_server.git
cd krishihaat_server
npm install
cp .env.example .env      # fill in your own values (table below)
npm run db:check          # connects and builds the indexes
npm run seed              # optional: demo crops, batches, orders and accounts
npm run dev               # http://localhost:5000/api/health
```

### Scripts
| Script | Description |
|---|---|
| `npm run dev` | Start in watch mode (`http://localhost:5000`) |
| `npm run build` | Production build to `dist/` |
| `npm start` | Run the production build |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:check` | Check the DB connection, create missing indexes, report stale ones (`-- --drop-stale` drops them) |
| `npm run seed` | Add the demo data and accounts; safe to run again (production: `-- --yes`) |
| `npm run admin:promote -- <email>` | Make an existing account admin (`--demote` to undo) |

### Health check
`GET /api/health` → `200 { "data": { "status": "ok", "database": "up" } }`, or `503` when the database is unreachable.

## 🔧 Environment variables
All configuration is read from `.env` and validated at startup (`src/config/env.ts`); a wrong value stops the server with the variable's **name** (never its value). Copy [`.env.example`](.env.example). **Never commit `.env`.**

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | – | `development` (default) or `production` |
| `PORT` | – | Default `5000` |
| `SERVER_URL` | prod | Public URL of this API; payment return URLs are built from it. Production: https, not localhost |
| `CLIENT_URL` | prod | Client origin(s), comma-separated: CORS, BetterAuth trusted origins, payment result redirects. Production: https |
| `MONGODB_URI` | ✅ | MongoDB connection string (`mongodb+srv://…`) |
| `DB_NAME` | – | Database name (default `krishihaat`) |
| `BETTER_AUTH_SECRET` | ✅ | ≥ 32 random characters (`openssl rand -base64 32`) |
| `BETTER_AUTH_URL` | ✅ | Public origin the browser uses for `/api/auth` = the **client** origin (the client rewrites `/api/auth/*` here) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | optional | Google login; setup in [docs/AUTH-SETUP.md](docs/AUTH-SETUP.md) |
| `STRIPE_SECRET_KEY` | for payments | Stripe **test** secret key (`sk_test_…`); without a gateway `POST /api/orders` answers 503 `PAYMENT_NOT_CONFIGURED` |
| `STRIPE_WEBHOOK_SECRET` | optional | Signing secret (`whsec_…`) for `POST /api/payments/stripe/webhook` |
| `PAYMENT_PROVIDER` | – | `stripe` or `sslcommerz`; empty = `stripe` when `STRIPE_SECRET_KEY` is set |
| `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` | optional | Legacy SSLCommerz sandbox gateway |
| `SSLCOMMERZ_IS_LIVE` | – | `false` (sandbox, default) |
| `GEMINI_API_KEY` | optional | Gemini key from Google AI Studio; without it the assistant answers 503 `AI_UNAVAILABLE` |
| `GEMINI_MODEL` | – | Default `gemini-2.5-flash` (with automatic fallbacks) |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_OPERATOR_PASSWORD`, `SEED_USER_PASSWORD` | seed only | Read by `npm run seed` only; choose your own passwords |

## 📡 API overview
Base URL `${SERVER_URL}/api`. Every response uses one envelope: `{ success: true, message, data, meta? }` or `{ success: false, message, errorCode, errors? }`. Missing or invalid token → **401**; wrong role, not the owner, or an unverified operator → **403**. Request bodies are strict: unknown or server-owned fields (price, total, email, role, status…) → **400**. Full contract: [docs/API.md](docs/API.md).

| Area | Endpoints | Access |
|---|---|---|
| Auth (BetterAuth) | `POST /auth/sign-up/email`, `POST /auth/sign-in/email`, Google, `GET /auth/token` (API JWT) | public |
| Profile | `GET /users/me`; profile updates through BetterAuth `update-user` (role / verification / email cannot be changed) | signed in |
| Crops | `GET /crops` · `POST /crops`, `PATCH /crops/:id`, `DELETE /crops/:id`, `GET /admin/crops` | public · admin |
| Batches | `GET /batches?search&category&district&sort&page&limit`, `GET /batches/:id` | public |
| | `POST /batches`, `PATCH /batches/:id`, `DELETE /batches/:id`, `PATCH /batches/:id/status`, `GET /batches/:id/orders`, `GET /batches/mine` | verified operator, own batches |
| Operator | `GET /operator/stats` | verified operator |
| Orders | `POST /orders`, `GET /orders/my`, `GET /orders/by-tran/:tranId`, `POST /orders/by-tran/:tranId/verify-payment` | buyer, own orders |
| Payments | `GET /payments/my` · `GET /payments/stripe/{success,cancel}?tranId=` · `POST /payments/stripe/webhook` | buyer · Stripe |
| Admin | `GET /admin/stats`, `GET /admin/users`, `PATCH /admin/users/:id/verify`, `GET /admin/batches`, `GET /admin/payments` | admin |
| AI | `POST /ai/assistant` | buyer |
| AI | `POST /ai/batch-description` · `POST /ai/operator-advice` | verified operator |
| AI | `POST /ai/crop-description` | admin |
| Photos | `POST /photos` · `GET /photos/:id` | logged in · public |

Example: `GET /api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc&page=1&limit=9` → `{ batches, total, page, totalPages, … }`.

## 🗄️ Data model
Six application collections (details, indexes and the rule map: [docs/DATABASE.md](docs/DATABASE.md)):

| Collection | Holds | References |
|---|---|---|
| `user` | Accounts (BetterAuth): name, email, role `user`/`operator`/`admin`, `isVerified`, phone, district, farmName | – |
| `crops` | Admin-managed crop list: name (unique), category (6), season, image, `isActive` | – |
| `batches` | One upcoming harvest: crop, title, district, harvest date, `totalKg`/`availableKg`, price, minimum order, delivery charge, status, operator | `cropId` → crops · `operatorEmail` → user |
| `orders` | A buyer's pre-order: batch snapshot, buyer and delivery details, kg, server-computed total, status, paymentStatus, `tranId` | `batchId` → batches · `buyerEmail` → user |
| `payments` | Every payment attempt (Stripe or SSLCommerz): VALID / FAILED / CANCELLED, amount, valId, card and bank details | `orderId` → orders · `batchId` → batches |
| `photos` | Uploaded batch, crop and profile photos. Other collections keep only the photo's URL | `ownerId` → user |

BetterAuth also keeps its own `session`, `account`, `verification` and `jwks` collections.

## 🔐 Authentication and authorization
- **Sign-in** happens with BetterAuth (email/password or Google). The client reaches `/api/auth/*` through its own rewrite, so session cookies are first-party.
- **API calls** carry a short-lived JWT (`Authorization: Bearer …`, 15 min) from `GET /api/auth/token`. `verifyToken` verifies it in-process.
- **Roles** come from the database on every request (`verifyUser` / `verifyOperator` / `verifyAdmin`), so an admin's verify / unverify or a role change applies on the very next request.
- **Ownership** is always derived from the token's account: buyers see only their own orders and payments; operators can change only their own batches (404 if missing, 403 if someone else's).
- **No privilege escalation:** sign-up can only choose buyer or operator (anything else becomes buyer); profile updates cannot change role, verification or e-mail; admins are created only from the command line (`admin:promote` or the seed).

Details: [docs/ARCHITECTURE.md §5](docs/ARCHITECTURE.md) · [docs/AUTH-SETUP.md](docs/AUTH-SETUP.md).

## 💳 Payment workflow (Stripe Checkout)
1. `POST /api/orders` (buyer): the server checks the batch is open, before harvest day, with enough stock; computes `total = kg × pricePerKg + deliveryCharge`; saves a **pending / unpaid** order with a unique `tranId`; opens a Stripe Checkout session in BDT and returns its `gatewayUrl`.
2. The buyer pays on Stripe's page (test card `4242 4242 4242 4242`).
3. Stripe sends the buyer back to `/api/payments/stripe/success?tranId=…` (and, if configured, posts a signed webhook). The redirect is **never trusted**: the server retrieves the Checkout session from Stripe and checks payment status, amount, currency and order id.
4. In **one transaction**: the VALID payment record is saved, stock is reduced with `findOneAndUpdate({ _id, status: "open", availableKg: { $gte: qty } }, { $inc: { availableKg: -qty } })`, and the order becomes confirmed / paid. If that update finds no stock (sold out meanwhile), the order is cancelled with `refund_pending` and the payment record is kept.
5. Cancel or expired sessions mark the order failed (unpaid) with a FAILED / CANCELLED record. Repeated returns and webhooks change nothing.

Setup (section 6 covers Stripe), the trust model and all states: [docs/PAYMENTS.md](docs/PAYMENTS.md).

## 🤖 AI Harvest Assistant (Gemini)
`POST /api/ai/assistant` (buyers only) answers questions such as *"I need 30 kg of mango in Dhaka, which batch is cheapest and what is the total?"*
- **Real data:** for every question the server reads the active crops and the batches that can be ordered right now (price, stock, minimum order, delivery charge, district, harvest date) and sends that snapshot to Gemini with a fixed system instruction: stay on agriculture and KrishiHaat, recommend only batches from the snapshot, say clearly when nothing matches, never claim to place an order or take a payment.
- **No invented batches:** the model may point at a batch only with a short reference (`[#3]`); the server replaces it with the real database record (returned as `batches[]` cards) and drops anything it did not issue.
- **Privacy:** nothing about the buyer is sent; e-mails and phone numbers typed into a question are removed first.
- **Limits and failures:** 6 questions a minute and 50 a day per buyer; Gemini busy or out of quota → automatic fallback to another Gemini model, then a friendly 429 / 503. The key stays in the server's `.env`.

**For operators and admins:** Moyna also drafts or improves batch titles and descriptions (English or Bangla), writes crop descriptions, and gives an operator up to three suggestions from their own open batches. The person reviews every text before saving it.

Design: [docs/ARCHITECTURE.md §9a](docs/ARCHITECTURE.md).

## 🌱 Seed data
`npm run seed` fills a database with realistic demo data. Every record is created **only if it is missing**, so running it again adds nothing and never changes stock twice.

1. In `.env`, set `SEED_ADMIN_EMAIL` and choose `SEED_ADMIN_PASSWORD`, `SEED_OPERATOR_PASSWORD`, `SEED_USER_PASSWORD` (≥ 6 characters with an upper- and a lower-case letter).
2. Run `npm run db:check`, then `npm run seed` (against a production database: `npm run seed -- --yes`).

| Creates | |
|---|---|
| Accounts | 1 admin (`SEED_ADMIN_EMAIL`), 2 verified operators, 1 operator waiting for verification, 2 buyers (e-mails in [Test accounts](#test-accounts)) |
| Crops | 10 in all 6 categories (1 deactivated) |
| Batches | 35 (31 open, enough for 4 pages of 9): open, sold out, dispatched, delivered and cancelled |
| Orders / payments | Paid orders with VALID records, a refund-pending order on the cancelled batch, one FAILED and one CANCELLED attempt |

All demo orders and payments are marked `isDemo: true`, with tranIds starting `SEED-` and valIds `SEED-DEMO-`: they are **not** real gateway transactions. Batch images are the client's own `/photos` files (Pexels), addressed through `CLIENT_URL`.

## 🧪 Testing
Tested against a real MongoDB replica set with the real app (HTTP), payment gateways and Gemini replaced by fakes at the network boundary:
- **Authorization:** every route × every role, bad tokens, unverified operators, cross-user and cross-operator access, profile privilege escalation.
- **Crops and batches:** CRUD rules, validation, search / filters / sorting / paging against an independent reference.
- **Orders and payments:** validation, duplicate and forged callbacks, failed and cancelled payments, network failures, 30 buyers racing for the last stock.
- **Operator and admin:** the status lifecycle with order cascades, buyer lists, aggregations checked against independent sums.
- **Seed, AI and a 13-step end-to-end journey,** plus database-error handling.
- Manual collection for Postman / Newman: [docs/postman](docs/postman/README.md).

## ☁️ Deployment
Deployed on Vercel (decision D4 in [docs/DECISIONS.md](docs/DECISIONS.md)); `api/index.ts` exports the app and `vercel.json` routes every path to it. Render also works with `npm run build` + `npm start`.

1. **MongoDB Atlas:** a database user limited to the app database; network access `0.0.0.0/0` (serverless IPs change).
2. **Create the project** from this repository and set every variable from the table above in the host's dashboard, with `NODE_ENV=production`, `SERVER_URL=https://<api-domain>`, `CLIENT_URL` and `BETTER_AUTH_URL=https://<client-domain>`. The server refuses to start in production if any of these is http or localhost.
3. From your machine, against the production URI: `npm run db:check` (indexes), then optionally `npm run seed -- --yes`.
4. **Google Cloud Console:** add `https://<client-domain>/api/auth/callback/google` as a redirect URI ([docs/AUTH-SETUP.md](docs/AUTH-SETUP.md)).
5. **Stripe:** set `STRIPE_SECRET_KEY`; return URLs are sent with every session. Optional webhook: `https://<api-domain>/api/payments/stripe/webhook` with the `checkout.session.*` events, secret in `STRIPE_WEBHOOK_SECRET`.
6. **Smoke test:** `/api/health`, `/api/auth/ok`, `GET /api/batches`, sign in, one Stripe test payment, one assistant question.

## 📦 Packages
| Package | Purpose |
|---|---|
| `express` 5 | HTTP server and routing |
| `mongoose` 9 | MongoDB models, validation, transactions, aggregation |
| `better-auth`, `@better-auth/mongo-adapter` | Authentication, sessions, Google login, JWT plugin |
| `zod` 4 | Request and environment validation |
| `express-rate-limit` | Per-buyer limits on the AI assistant |
| `helmet`, `cors` | Security headers, cross-origin access for the client |
| `dotenv` | Loads `.env` |
| dev: `typescript`, `tsx`, `tsup`, `@types/*` | Type safety, dev runner, production bundle |

Stripe, SSLCommerz and Gemini are called with small built-in `fetch` clients (`src/lib/`), so no SDK is needed.

## 📄 License
Built as an assessment project for Programming Hero (Assignment 10). Photos: Pexels (free licence).
