# KrishiHaat Server: API Contract

Base URL: `${SERVER_URL}/api`. Every JSON response uses the envelope in [CONVENTIONS.md](CONVENTIONS.md#api-responses).
Legend: 🌐 public · 🔑 `verifyToken` · 👤 `verifyUser` · 🧑‍🌾 `verifyOperator` · ✅ `requireVerifiedOperator` · 🛡️ `verifyAdmin` · 🔒 owner check (`requireBatchOwner`: missing → 404, not yours → 403)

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
| GET | `/crops` | 🌐 **(spec)** | `?active=true` for the operator dropdown; `?category=` |
| GET | `/crops/:id` | 🌐 | |
| POST | `/crops` | 🔑🛡️ **(spec)** ⏳ | Unique name → 409 `DUPLICATE` |
| PATCH | `/crops/:id` | 🔑🛡️ **(spec)** ⏳ | Also used for activate/deactivate (`{ isActive }`) |
| DELETE | `/crops/:id` | 🔑🛡️ **(spec)** ⏳ | 409 `CROP_IN_USE` if any batch references it |

## Batches (`modules/batch`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/batches` | 🌐 **(spec)** | Only `status: "open"`. `operatorEmail` is never returned publicly. (Segment 5 serves `page`/`limit` only; search/filter/sort arrive with the listing segment.) Query: `search`, `category`, `district`, `sort` = `price-asc` \| `price-desc` \| `harvest-asc` \| `newest` (default), `available=true` (availableKg > 0, used by Home), `page` (default 1), `limit` (default 9, max 24). → `data: Batch[]`, `meta: { page, limit, total, totalPages }` |
| GET | `/batches/:id` | 🌐 **(spec)** | Any status (details page shows the state). 404 if missing; malformed id → 400. No `operatorEmail` |
| GET | `/batches/mine` | 🔑🧑‍🌾 (verification not required) | The operator's batches + `soldKg`; `?status=` |
| POST | `/batches` | 🔑🧑‍🌾✅ **(spec)** ⏳ | Active crop only; harvestDate in the future; `availableKg = totalKg`; operator fields come from the DB user |
| PATCH | `/batches/:id` | 🔑🧑‍🌾✅🔒 **(spec)** ⏳ | Owner only, `open` only; `totalKg ≥ soldKg`; availableKg is recomputed |
| DELETE | `/batches/:id` | 🔑🧑‍🌾✅🔒 **(spec)** ⏳ | Owner; 409 `BATCH_HAS_ORDERS` if any confirmed/dispatched/delivered order exists |
| PATCH | `/batches/:id/status` | 🔑🧑‍🌾✅🔒 **(spec)** ⏳ | `{ status: "dispatched" \| "delivered" \| "cancelled" }`; state machine + order cascade |
| GET | `/batches/:id/orders` | 🔑🧑‍🌾✅🔒 **(spec)** | Owner only; `data: { summary: { totalOrders, kgSold, kgLeft, revenue }, orders: Order[] }` |
| GET | `/operator/stats` | 🔑🧑‍🌾✅ **(spec)** ⏳ | Aggregation: totalBatches, openBatches, totalKgSold, totalRevenue |

## Orders (`modules/order`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| POST | `/orders` | 🔑👤 **(spec)** ⏳ | Body: `batchId, quantityKg, buyerPhone, deliveryDistrict, deliveryAddress`. Never accepts amounts. → `{ orderId, tranId, gatewayUrl }` |
| GET | `/orders/my` | 🔑👤 **(spec)** | `?status=` |
| GET | `/orders/my/stats` | 🔑👤 | (not mounted yet) totalOrders, activeOrders, totalKg, totalSpent |
| GET | `/orders/by-tran/:tranId` | 🔑👤 | Owner only (another buyer's tranId → 404, same as missing); used by the /payment/* pages |
| POST | `/orders/:id/retry-payment` | 🔑👤 | **Pending decision A1**: new tranId for a `failed` order whose batch is still orderable |

## Payments (`modules/payment`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/payments/my` | 🔑👤 **(spec)** | Buyer's payment records |
| POST | `/payments/sslcommerz/success` | gateway | Validates `val_id` server-to-server, settles, 303 → client |
| POST | `/payments/sslcommerz/fail` | gateway | 303 → `/payment/fail?tranId=` |
| POST | `/payments/sslcommerz/cancel` | gateway | 303 → `/payment/cancel?tranId=` |

## Admin (`modules/admin`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| GET | `/admin/stats` | 🔑🛡️ **(spec)** ⏳ | totalUsers, totalOperators, pendingOperators, totalBatches, totalRevenue, chart series |
| GET | `/admin/users` | 🔑🛡️ **(spec)** | `?role=` |
| PATCH | `/admin/users/:id/verify` | 🔑🛡️ **(spec)** | Strict body `{ isVerified: boolean }` (any other field → 400); non-operator target → 400; unknown id → 404. Never changes `role` |
| GET | `/admin/batches` | 🔑🛡️ **(spec)** | `?status=`; includes soldKg |
| GET | `/admin/payments` | 🔑🛡️ **(spec)** | `?status=`; `meta.totalValidRevenue` |

## AI (`modules/ai`)
| Method | Path | Guard | Notes |
|---|---|---|---|
| POST | `/ai/chat` | 🔑👤 **(spec: buyer features)** ⏳ | Moyna harvest assistant; prompt includes open batches + active crops. 429 `AI_RATE_LIMITED` |
| POST | `/ai/batch-description` | 🔑🧑‍🌾✅ ⏳ | Operator description writer (optional 2nd AI feature) |
| GET | `/ai/storage-tips/:batchId` | 🌐 or 🔑 | Optional; decided with D8 |
