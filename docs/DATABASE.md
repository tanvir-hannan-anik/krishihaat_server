# KrishiHaat Server: Database

MongoDB (Atlas in production), one database (`DB_NAME`, default `krishihaat`), accessed through Mongoose 9.
**Six application collections** (the assignment's five plus `photos`, ADR-055), plus the ones BetterAuth manages itself.

| # | Collection | Model (file) | Written by |
|---|---|---|---|
| 1 | `user` (= "users") | `User` (`modules/user/user.model.ts`) | BetterAuth (sign-up, update-user); the admin service writes `isVerified` only |
| 2 | `crops` | `Crop` (`modules/crop/crop.model.ts`) | Admin |
| 3 | `batches` | `Batch` (`modules/batch/batch.model.ts`) | Verified operator (owner) |
| 4 | `orders` | `Order` (`modules/order/order.model.ts`) | Buyer (create); payment flow and batch status cascade |
| 5 | `payments` | `Payment` (`modules/payment/payment.model.ts`) | SSLCommerz callback flow |
| 6 | `photos` | `Photo` (`modules/photo/photo.model.ts`) | Any logged-in account (upload). Holds `data`, `contentType`, `size`, `ownerId`; index `ownerId` |
| – | `session`, `account`, `verification`, `jwks` | none (BetterAuth) | BetterAuth. **Not counted** above |

## Relationships
```
crops 1 ──< batches            batches.cropId        (ObjectId ref "Crop")
users(operator) 1 ──< batches  batches.operatorEmail
batches 1 ──< orders           orders.batchId        (ObjectId ref "Batch")
users(buyer) 1 ──< orders      orders.buyerEmail
orders 1 ──< payments          payments.orderId (ref "Order") + payments.tranId
batches 1 ──< payments         payments.batchId (ref "Batch")
```
Email links follow the assignment. Emails are stored lower-cased on every model. Snapshot fields (cropName, farmName, buyer info, prices, image) are copied at creation and are **not** re-synced, so history stays accurate.

## Field rules beyond the spec
| Model | Field | Rule |
|---|---|---|
| all | `createdAt`, `updatedAt` | Mongoose timestamps (BetterAuth maintains the same fields on `user`) |
| User | `role` | `user` \| `operator` \| `admin`, default `user` |
| User | `isVerified` | default `false` |
| User | `district` | one of the 64 districts (`constants/districts.ts`) |
| Crop | `name` | required, unique **case-insensitive** (collation index) |
| Crop | `category` | `Fruit`, `Vegetable`, `Rice & Grain`, `Fish`, `Honey & Dairy`, `Spice` |
| Crop/Batch | `image` | required http(s) URL |
| Batch | kg and money fields | **whole numbers**; `totalKg ≥ 1`, `pricePerKg ≥ 1`, `minOrderKg ≥ 1`, `deliveryCharge ≥ 0` |
| Batch | `availableKg` | forced to `totalKg` on create; `0 ≤ availableKg ≤ totalKg`; `minOrderKg ≤ totalKg` |
| Batch | `harvestDate` | calendar day stored as UTC midnight; see "Dates" |
| Batch | virtuals | `soldKg = totalKg − availableKg`, `isSoldOut` (in JSON output) |
| Order | `totalAmount` | **always recomputed** in `pre("validate")` = `quantityKg × pricePerKg + deliveryCharge`; a client value is overwritten |
| Order | `quantityKg` | whole number ≥ 1 (the min/available checks are in `order.rules.ts`) |
| Order | `buyerPhone` | Bangladeshi mobile `01XXXXXXXXX` (optional `+88`) |
| Order | `tranId` | required, **unique** |
| Payment | `valId` | required when `status = "VALID"` |
| Payment | `currency` | `BDT` only |

## Indexes
| Collection | Index | Serves |
|---|---|---|
| user | `email` unique | **created by the BetterAuth adapter**, intentionally not declared in Mongoose |
| user | `{role, createdAt}`, `{role, isVerified}` | admin users filter, pending-operator count |
| crops | `uniq_crop_name_ci` `{name}` unique, collation en/2 | unique names |
| crops | `{isActive, category}` | active-crop dropdown |
| batches | `{status, createdAt:-1, _id:-1}`, `{status, pricePerKg, _id}`, `{status, harvestDate, _id}` | public list, no category filter: each sort read straight from the index (desc sorts walk backwards) |
| batches | `{status, category, createdAt:-1, _id:-1}`, `{status, category, pricePerKg, _id}`, `{status, category, harvestDate, _id}` | public list filtered by category (6 values, ~1/6 of the catalogue each) |
| batches | `{status, district, category}` | public list filtered by district (64 values, selective) ± category; small top-k sort |
| batches | `{operatorEmail, createdAt}` | My Batches, operator stats |
| batches | `{cropId}` | crop-in-use check |
| orders | `uniq_order_tran_id` `{tranId}` unique | payment callback lookup |
| orders | `{buyerEmail, createdAt}`, `{buyerEmail, status}` | My Orders + filter, buyer stats |
| orders | `{batchId, status}` | buyer list, status cascade, delete guard |
| orders | `{operatorEmail, status}` | operator stats |
| payments | `uniq_valid_payment_per_tran` `{tranId}` unique **partial** (`status: "VALID"`) | idempotent settlement: one VALID per tranId |
| payments | `{orderId, createdAt}`, `{buyerEmail, createdAt}`, `{operatorEmail, status}`, `{status, createdAt}` | history, revenue, admin transactions |

**Building indexes:**
- Development: `autoIndex` is on.
- Production: `autoIndex` is off. Run `npm run db:check` once against the production URI after any schema change. It uses `createIndexes()` and **never drops** indexes.
- Never use `syncIndexes()`: it would drop BetterAuth's email index on `user`.
- Stale indexes (in the DB but no longer in a schema) are **reported** by `db:check` and dropped only with `npm run db:check -- --drop-stale`; never on `user`.

### Public batch listing: query plans (Segment 7)
Measured with `explain("executionStats")` on 20,000 seeded batches (10,000 open), page 2 of 9:

| Query | Before (Segment 6 indexes) | After |
|---|---|---|
| no filter, any of the 4 sorts | 10,001 keys + docs, blocking in-memory `SORT` | 18 keys, 9 docs, no `SORT` |
| category + any sort | 3,334 keys + docs, `SORT` | 18 keys, 9 docs, no `SORT` |
| district (± category) + sort | 110–149 docs, `SORT` | 59–149 docs, small top-k `SORT` (kept on purpose: 64 districts × 4 sorts is too many indexes) |
| search + sort | 10,001 docs, `SORT` | 18–90 docs, no `SORT` (stops after 18 matches) |

Why it was slow: every sort ends with `_id` (stable paging), and no index contained it, so MongoDB had to sort in memory. Notes:
- `search` is a case-insensitive substring regex (escaped), so it cannot use an index to *find* rows; it filters while walking the sort index. `countDocuments` for a search still reads every open batch, which is fine at catalogue scale (thousands). A `$text` index was rejected: it matches whole words only ("man" would not find "mango"). Upgrade path: Atlas Search.
- `countDocuments` is skipped when the page itself proves the total (a short page, or an empty first page): see `BatchService.listPublic`.
- `availableKg` is not indexed on purpose: the payment settlement's `$inc` then touches no index.

## Business-rule enforcement map
| Rule | Where |
|---|---|
| Only verified operators create batches; crop must be active | `requireVerifiedOperator` middleware + `batch.rules.assertCanCreateBatch` in `BatchService.create` |
| Crop / operator data on a batch come from the DB, never the body | `createBatchBody` is strict (server-derived keys → 400); `BatchService.create` copies them |
| Crop names unique (case-insensitive) | `CropService.assertNameFree` (friendly 409) + `uniq_crop_name_ci` index |
| Batch starts with `availableKg = totalKg` | `Batch` `pre("validate")` |
| Order only from an open batch before its harvest day, not sold out | `order.rules.assertBatchOrderable` |
| Quantity: whole, ≥ min, ≤ available | `order.rules.assertValidQuantity` + model `wholeNumber` |
| Server computes `totalAmount` | `Order` `pre("validate")` via `order.rules.computeTotalAmount` |
| Stock decreases only after a validated payment, never below 0 | payment settlement (`payment.service.ts`, Segment 8; see PAYMENTS.md): `Batch.findOneAndUpdate({ _id, status:"open", availableKg:{ $gte: qty } }, { $inc:{ availableKg: -qty } }, { returnDocument:"after" })` + partial unique VALID index |
| Crop used by a batch can't be deleted | `Crop` query middleware on `deleteOne`/`deleteMany`/`findOneAndDelete` → 409 `CROP_IN_USE` |
| Batch that took money can't be deleted (confirmed/dispatched/delivered orders, or refund_pending orders) | `Batch` query middleware → 409 `BATCH_HAS_ORDERS` (ADR-045) |
| Operators can't modify others' batches | `batch.rules.assertOwner` + services filter by `operatorEmail` from the token |
| Edit only while open; `totalKg ≥ sold` | `BatchService.update`: one conditional pipeline update (filter: owner + `open` + `$expr` sold/min checks; `availableKg = total − sold` computed in the DB; client values wrapped in `$literal`). On no match the rules `assertEditable` / `nextAvailableKg` report why |
| Status machine + order cascade | `batch.rules.BATCH_TRANSITIONS` / `assertTransition`; `BatchService.changeStatus` runs the conditional batch update (owner + current status) and the `Order.updateMany` cascade in one transaction (`utils/transaction.inTransaction`, ADR-043) |
| Revenue = VALID payments whose order is still paid | `payment/payment.stats.ts` (`SalesStats`) aggregation pipelines; operator figures prove ownership with a `$lookup` on the batch (ADR-042) |

> Mongoose 9 note: `{ new: true }` is deprecated (it logs a warning). Use `{ returnDocument: "after" }`, which is equivalent to the spec's Challenge 4 snippet.
> Update queries don't run cross-field validators. Services must pass `{ runValidators: true }` and use the rule helpers for cross-field checks.

## Dates
- `harvestDate` is a calendar day stored as `YYYY-MM-DDT00:00:00.000Z` (`utils/dates.toHarvestDate`).
- "Today" is the calendar day in **Asia/Dhaka**.
- A batch is orderable while `today < harvestDay`; orders close **on** the harvest date, as the spec says.
- A new batch's harvest date must be after today.

## Money and units
All amounts are **whole BDT** and all quantities are **whole kg**. That keeps SSLCommerz amount checks exact and avoids floating-point errors.

## Verified (Segment 3)
45 checks passed against a real MongoDB 1-node replica set:
- every validator above;
- the case-insensitive unique crop name, unique tranId and the partial unique VALID index;
- both delete guards;
- server-side `totalAmount`;
- the Dhaka harvest-day cut-off;
- the status machine;
- a 10-buyer race on the atomic decrement (100 kg, 30 kg each → 3 succeed, 10 kg left).
