# KrishiHaat Server: API Contract

Base URL: `${SERVER_URL}/api`. Every JSON response uses the envelope in [CONVENTIONS.md](CONVENTIONS.md#api-responses).
Legend: 🌐 public · 🔑 `verifyToken` · 👤 `verifyUser` · 🧑‍🌾 `verifyOperator` · ✅ `requireVerifiedOperator` · 🛡️ `verifyAdmin` · 🔒 owner check (`requireBatchOwner`: missing → 404, not yours → 403)

**Status (Segment 8):** orders + SSLCommerz payments are live (sandbox; credentials optional, see [PAYMENTS.md](PAYMENTS.md)).

**Earlier (Segment 7):** crop CRUD and batch create / list / details / update / delete are live; the public catalogue (`GET /batches`) has full server-side search, filters, sorting and pagination (example: `GET /api/batches?search=mango&category=Fruit&district=Rajshahi&sort=price-asc&page=1&limit=9`). Bodies are **strict**: an unknown or server-derived field → 400. Manual test collection: [postman/](postman/README.md).

**Status (Segment 5, authorization):** every route below is mounted with its final guards. Rows marked ⏳ answer **501 `NOT_IMPLEMENTED`** after the guards pass; their logic arrives in its feature segment. Guard failures: no/invalid token → 401 `UNAUTHORIZED`, wrong role or not the owner → 403 `FORBIDDEN`, unverified operator → 403 `OPERATOR_NOT_VERIFIED`.
Rows marked **(spec)** are named in the assignment's middleware table and must keep their exact path and guards.

## Health
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/health` | 🌐 | `{ status: "ok" }` |

## Auth (BetterAuth, `modules/auth`)
The client calls these through its own origin (Next rewrite). They are not wrapped in the envelope; BetterAuth's own format applies.
| Path | Purpose |
|---|---|
| `POST /auth/sign-up/email` | name, email, password (6+, upper + lower), role (`user`/`operator`; anything else → `user`), phone (BD mobile), district (one of 64), farmName (required for operator). Invalid → 400 `{ code: "VALIDATION_ERROR", field, message }`; duplicate email → 422 |
| `POST /auth/sign-in/email` | email + password |
| `POST /auth/sign-in/social` | `{ provider: "google", callbackURL }` |
| `GET /auth/callback/google` | OAuth callback (on the client origin) |
| `POST /auth/sign-out` | |
| `GET /auth/get-session` | session + user (with additional fields) |
| `POST /auth/update-user` | name, image, phone, district, address, farmName (operators only). `role`, `isVerified`, `email`, `emailVerified` → **403 FORBIDDEN_FIELD** |
| `GET /auth/token` | JWT for the Express API (jwt plugin) |
| `GET /auth/jwks` | public keys for verification |

## Users (`modules/user`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/users/me` | 🔑 | Fresh profile from the DB, including `role` and `isVerified` (operator banner, guards) |

## Crops (`modules/crop`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/crops` | 🌐 **(spec)** | **Active crops only**, sorted by name; `?category=` |
| GET | `/crops/:id` | 🌐 | Active crop; inactive or missing → 404 |
| POST | `/crops` | 🔑🛡️ **(spec)** | Body: `name` (2–80), `category` (one of 6), `image` (http/https URL), `season?`, `description?`, `isActive?` (default true) → **201**. Name unique case-insensitively → 409 `DUPLICATE` |
| PATCH | `/crops/:id` | 🔑🛡️ **(spec)** | Any subset of the create fields (empty → 400). Activate/deactivate with `{ isActive }`. Renames re-check uniqueness. Batches keep their snapshot `cropName` |
| DELETE | `/crops/:id` | 🔑🛡️ **(spec)** | 409 `CROP_IN_USE` if any batch references it (deactivate instead); 404 if missing |

## Batches (`modules/batch`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/batches` | 🌐 **(spec)** | Only `status: "open"`; `operatorEmail` never returned. Query (all optional, combinable): `search` (title **or** crop name, case-insensitive substring, regex-escaped, trimmed, ≤ 80 chars), `category` (one of the 6), `district` (one of the 64), `sort` = `newest` (default) \| `price-asc` \| `price-desc` \| `harvest-asc`, `available=true` (at least one minimum order left), `page` (default 1), `limit` (default 9, max 24). **Invalid values:** unknown `sort`/`category`/`district`/`available` or `search` > 80 → 400 `VALIDATION_ERROR` naming the field; `page`/`limit` never fail (non-number, ≤ 0 or empty → default, decimals floored, `limit` > 24 → 24, `page` > 1000 → 1000); empty params = not set; a repeated key uses its first value; unknown keys (`status`, `operatorEmail`, `$where`, `x[$ne]`…) are ignored. → `data: { batches, total, page, limit, totalPages, hasNextPage, hasPrevPage, query }` (no `meta`; ADR-031). `total`/`totalPages` count the whole filtered query; no match → `batches: []`, `total: 0`, `totalPages: 0` and a hint message; a page past the end → `[]` with the real total. Each batch adds `soldKg`, `isSoldOut` (availableKg < minOrderKg) and `isOrderable` (open, not sold out, before harvest day) |
| GET | `/batches/:id` | 🌐 **(spec)** | Any status (details page shows the state). 404 if missing; malformed id → 400. No `operatorEmail`. Adds `soldKg`, `isSoldOut`, `isOrderable` |
| GET | `/batches/mine` | 🔑🧑‍🌾 (verification not required) | The operator's batches + `soldKg`; `?status=` |
| POST | `/batches` | 🔑🧑‍🌾✅ **(spec)** | Body: `cropId`, `title` (5–120), `description` (10–2000), `image`, `district`, `harvestDate` (`YYYY-MM-DD`, after today in Bangladesh), `totalKg`/`minOrderKg` (whole ≥ 1, min ≤ total), `pricePerKg` (whole ≥ 1), `deliveryCharge` (whole ≥ 0) → **201**. `cropName`/`category` from the crop, `operatorName`/`operatorEmail`/`farmName` from the DB user, `availableKg = totalKg`, `status = open`; sending any of these → 400. Missing crop → 404; inactive → 409 `CROP_INACTIVE` |
| PATCH | `/batches/:id` | 🔑🧑‍🌾✅🔒 **(spec)** | Any subset of the create fields except `cropId`. Owner only; `open` only (else 409 `BATCH_NOT_EDITABLE`); `totalKg ≥ soldKg` (else 409 `TOTAL_BELOW_SOLD`); `availableKg = totalKg − soldKg` recomputed in the same atomic write |
| DELETE | `/batches/:id` | 🔑🧑‍🌾✅🔒 **(spec)** | Owner; 409 `BATCH_HAS_ORDERS` if any confirmed/dispatched/delivered order exists (pending/failed orders don't block) |
| PATCH | `/batches/:id/status` | 🔑🧑‍🌾✅🔒 **(spec)** ⏳ | `{ status: "dispatched" \| "delivered" \| "cancelled" }`; state machine + order cascade |
| GET | `/batches/:id/orders` | 🔑🧑‍🌾✅🔒 **(spec)** | Owner only; `data: { summary: { totalOrders, kgSold, kgLeft, revenue }, orders: Order[] }` |
| GET | `/operator/stats` | 🔑🧑‍🌾✅ **(spec)** ⏳ | Aggregation: totalBatches, openBatches, totalKgSold, totalRevenue |

## Orders (`modules/order`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| POST | `/orders` | 🔑👤 **(spec)** | Strict body: `batchId`, `quantityKg` (whole ≥ 1), `deliveryAddress` (5–300), optional `buyerPhone` / `deliveryDistrict` (default: profile). Price, charge, total, buyer identity, status, tranId → 400 if sent. 503 `PAYMENT_NOT_CONFIGURED` without SSLCommerz credentials; 404 batch; 409 `BATCH_NOT_ORDERABLE` (not open, harvest day reached, < one minimum order left); 400 below `minOrderKg`; 409 `INSUFFICIENT_STOCK` above `availableKg`; 400 `AMOUNT_OUT_OF_RANGE` (total outside ৳10–৳500,000); 502 `PAYMENT_GATEWAY_ERROR` (order closed as failed). → **201** `{ orderId, tranId, totalAmount, gatewayUrl, order }` (pending/unpaid; stock not reserved). See [PAYMENTS.md](PAYMENTS.md) |
| GET | `/orders/my` | 🔑👤 **(spec)** | `?status=` |
| GET | `/orders/my/stats` | 🔑👤 | (not mounted yet) totalOrders, activeOrders, totalKg, totalSpent |
| GET | `/orders/by-tran/:tranId` | 🔑👤 | Owner only (another buyer's tranId → 404, same as missing); used by the /payment/* pages |
| POST | `/orders/by-tran/:tranId/verify-payment` | 🔑👤 | Owner only. Re-checks an unpaid order with SSLCommerz by tran_id and settles a found payment (missed/unverifiable callback). → `{ outcome, order }`; 502 if SSLCommerz is unreachable |
| POST | `/orders/:id/retry-payment` | 🔑👤 | **Pending decision A1**: new tranId for a `failed` order whose batch is still orderable |

## Payments (`modules/payment`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/payments/my` | 🔑👤 **(spec)** | The caller's VALID / FAILED / CANCELLED records (by token email) |
| POST | `/payments/sslcommerz/success` | gateway | Form post. Validation API decides; settles in one transaction (Challenge 4). 303 → `CLIENT/payment/success` · `sold-out` (refund_pending) · `fail` · `pending` (`?tranId=`) |
| POST | `/payments/sslcommerz/fail` | gateway | pending → failed + FAILED record (once); a paid order is never downgraded. 303 → `/payment/fail?tranId=` |
| POST | `/payments/sslcommerz/cancel` | gateway | pending → failed + CANCELLED record (once). 303 → `/payment/cancel?tranId=` |
| POST | `/payments/sslcommerz/ipn` | gateway | Server-to-server notice (sent when `SERVER_URL` is https). VALID → same validation path; other statuses → unpaid attempt. → 200 `{ outcome }` |

## Admin (`modules/admin`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/admin/stats` | 🔑🛡️ **(spec)** ⏳ | totalUsers, totalOperators, pendingOperators, totalBatches, totalRevenue, chart series |
| GET | `/admin/users` | 🔑🛡️ **(spec)** | `?role=` |
| PATCH | `/admin/users/:id/verify` | 🔑🛡️ **(spec)** | Strict body `{ isVerified: boolean }` (any other field → 400); non-operator target → 400; unknown id → 404. Never changes `role` |
| GET | `/admin/crops` | 🔑🛡️ | Every crop incl. inactive + `batchCount` (delete vs deactivate). `?status=active\|inactive`, `?category=` |
| GET | `/admin/batches` | 🔑🛡️ **(spec)** | `?status=`; includes soldKg |
| GET | `/admin/payments` | 🔑🛡️ **(spec)** | `?status=`; `meta.totalValidRevenue` |

## AI (`modules/ai`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| POST | `/ai/chat` | 🔑👤 **(spec: buyer features)** ⏳ | Moyna harvest assistant; prompt includes open batches + active crops. 429 `AI_RATE_LIMITED` |
| POST | `/ai/batch-description` | 🔑🧑‍🌾✅ ⏳ | Operator description writer (optional 2nd AI feature) |
| GET | `/ai/storage-tips/:batchId` | 🌐 or 🔑 | Optional; decided with D8 |
