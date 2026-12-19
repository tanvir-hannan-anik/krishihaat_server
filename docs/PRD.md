# KrishiHaat: Product Requirements (Server scope)

Source: *Assignment-10_CAT_0008* (60 marks: main 50, challenges 10). This file restates what the **API** must guarantee. Page/UX requirements live in the client repo's PRD.

## 1. Product
KrishiHaat lets verified farmer groups (**Operators**) sell an upcoming harvest as a **Harvest Batch** (e.g. "Rajshahi Himsagar Mango, 2,000 kg, harvest 10 June, ৳120/kg"). City **Buyers** pre-order N kg and pay in full via **SSLCommerz** (sandbox). The **Admin** manages crops, verifies operators and watches analytics. A **Gemini** assistant ("Moyna") helps users with real platform data.

## 2. Roles
| Role | Capabilities |
|---|---|
| user (buyer) | browse, pre-order, pay, track orders, payment history, AI assistant |
| operator | must be verified by the admin; create/edit/delete own batches; status changes; buyer list per batch; stats |
| admin | crop CRUD, verify/unverify operators, list users / batches / payments, platform analytics. Created by seed only |

## 3. Workflow
1. Register as user or operator (operator → `isVerified: false`). Anything else sent as the role → `user`.
2. The admin creates crops; inactive crops can't be used for new batches.
3. The admin verifies an operator → it can create batches.
4. Batch created `open`, `availableKg = totalKg`.
5. Buyer orders → server validates and prices → order `pending/unpaid` + unique `tranId` → SSLCommerz.
6. Validated payment → order `confirmed/paid`, VALID payment record, `availableKg -= qty` (atomic). Fail/cancel → order `failed` + FAILED/CANCELLED record.
7. Operator: open→dispatched→delivered (orders follow), or open→cancelled (confirmed orders → cancelled + refund_pending).

## 4. Data (the 5 spec collections; uploaded photos are kept in a sixth, ADR-055)
**users** (BetterAuth `user`): name, email, image, role(`user|operator|admin`, default user), phone, district (64), address, farmName, isVerified (default false), createdAt.
**crops**: name (unique), category (`Fruit|Vegetable|Rice & Grain|Fish|Honey & Dairy|Spice`), image, season, description, isActive (default true), createdAt.
**batches**: cropId, cropName, category, title, description, image, district, harvestDate, totalKg, availableKg, pricePerKg, minOrderKg, deliveryCharge, status (`open|dispatched|delivered|cancelled`), operatorName, operatorEmail, farmName, createdAt.
**orders**: batchId, batchTitle, cropName, image, harvestDate, operatorEmail, farmName, buyerName, buyerEmail, buyerPhone, deliveryAddress, deliveryDistrict, quantityKg, pricePerKg, deliveryCharge, totalAmount, status (`pending|confirmed|dispatched|delivered|failed|cancelled`), paymentStatus (`unpaid|paid|refund_pending`), tranId (unique), createdAt.
**payments**: orderId, batchId, tranId, valId, amount, currency (`BDT`), status (`VALID|FAILED|CANCELLED`), cardType, buyerEmail, operatorEmail, cropName, createdAt.

## 5. Business rules the server enforces
- R1 Batch create: verified operator + active crop. Batch create/update/delete/status also require a verified operator (Challenge 2).
- R2 Orders only for `open` batches whose harvestDate has not passed.
- R3 `quantityKg`: integer, ≥ minOrderKg, ≤ availableKg.
- R4 `totalAmount` is computed on the server only.
- R5 `availableKg` decreases only after a validated payment, through an atomic conditional update; it never goes below 0 (Challenge 4).
- R6 Edit only while `open`; `totalKg ≥ soldKg`. Delete only with no paid or refund-pending orders (ADR-045).
- R7 A crop in use can't be deleted (only deactivated).
- R8 Ownership: buyers see their own orders and payments; operators see their own batches and those batches' orders. Scope always comes from the token email.
- R9 Status machine and cascade (ARCHITECTURE §7.1).

## 6. Challenges (server parts)
- C1 Search (title/cropName), filter (category, district), sort (price asc/desc, harvest soonest) in MongoDB.
- C2 `verifyToken` (401), `verifyUser`/`verifyOperator`/`verifyAdmin` (403), on the exact spec route table.
- C3 `page`/`limit` pagination (9/page) returning total and totalPages.
- C4 No overselling (see R5).

## 7. AI (must)
`modules/ai`; key only in server `.env`; system instruction for an on-topic KrishiHaat assistant; prompts include real open batches and crops; friendly 429/5xx handling.

## 8. Non-functional
- Modular pattern (routes/controller/service/model per module).
- Secrets only in `.env` (Mongo, BetterAuth, JWT/JWKS, SSLCommerz, Gemini, Google).
- No CORS/404/504 in production; callbacks point at the deployed server.
- Seed: ≥ 8 crops, ≥ 2 verified operators, ≥ 10 batches (open, sold out, dispatched, delivered), paid orders, working test accounts.
- ≥ 12 meaningful commits; a README with purpose, live URL, admin credentials, features, packages and the AI feature.
