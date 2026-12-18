# Architecture Decision Log (server)

Format: ID · date · status · decision · why. Newest last. Statuses: Proposed / Accepted / Superseded.

| ID | Date | Status | Decision | Why |
|---|---|---|---|---|
| ADR-001 | 2026-12-18 | Proposed | Two independent apps (Express API + Next client), one MongoDB database, no microservices | Matches the assignment; keeps the deploy simple |
| ADR-002 | 2026-12-18 | Proposed | Server is ESM TypeScript, Express 5, Mongoose 9 | BetterAuth is ESM-only; Express 5 forwards async errors |
| ADR-003 | 2026-12-18 | Proposed | BetterAuth runs in the Express server (`modules/auth`); all auth secrets stay server-side | User's stack choice; one owner for identity data |
| ADR-004 | 2026-12-18 | Proposed | The client reaches `/api/auth/*` through a Next.js rewrite; `BETTER_AUTH_URL` = client origin | First-party cookies, so reloads keep the session, Safari works, and `proxy.ts` can see the cookie (BetterAuth cookie docs recommend this) |
| ADR-005 | 2026-12-18 | Proposed | The API is authorised by a BetterAuth `jwt()` plugin token (EdDSA, 15 min) verified with jose remote JWKS; roles are re-read from the DB | Challenge 2; BetterAuth doesn't issue an API JWT without the plugin |
| ADR-006 | 2026-12-18 | Proposed | `role` is input-enabled and sanitised in `user.create.before`, then stripped in `user.update.before`; `isVerified` is `input:false` | Lets users choose user/operator at sign-up without escalation |
| ADR-007 | 2026-12-18 | Proposed | Mongoose and the BetterAuth adapter share one MongoClient (`mongoose.connection.getClient()`) | One pool; transactions; versions compatible (driver 7.9, adapter `^6‖^7`) |
| ADR-008 | 2026-12-18 | Proposed | Payment settlement: validate → insert VALID payment (partial unique index on tranId) → atomic conditional `$inc` → update order, all in one transaction | Idempotent callbacks + Challenge 4 no-oversell |
| ADR-009 | 2026-12-18 | Proposed | Response envelope `{ success, message, data, meta? }`; errors `{ success:false, message, errorCode, errors? }` | One shape for the client's error normaliser |
| ADR-010 | 2026-12-18 | Proposed | Seed users are created through `auth.api.signUpEmail` in-process | Real BetterAuth hashes; no copied hashing code |
| ADR-011 | 2026-12-18 | Accepted | Relative imports use explicit `.js` suffixes; TypeScript pinned to 5.9 | Works under bundlers and plain Node ESM alike; npm `latest` is TS 7 (native), which is too new for the ecosystem |
| ADR-012 | 2026-12-18 | Accepted | Integrity rules that must never be bypassed live in the model: availableKg = totalKg on create, server `totalAmount`, crop-in-use and batch-has-orders delete guards. Context-dependent rules live in pure `*.rules.ts` helpers | Defence in depth; the rules are unit-testable without HTTP |
| ADR-013 | 2026-12-18 | Accepted | All kg quantities and BDT amounts are whole numbers | Exact SSLCommerz amount matching; the spec requires whole kg anyway |
| ADR-014 | 2026-12-18 | Accepted | `harvestDate` = calendar day at UTC midnight; "today" = Asia/Dhaka; orderable while today < harvest day | The spec says "orders close on this date"; timezone-safe |
| ADR-015 | 2026-12-18 | Accepted | `autoIndex` only outside production; `npm run db:check` (createIndexes, never drop) for production; never `syncIndexes` | Avoids index builds on cold starts and protects BetterAuth's email index |
| ADR-016 | 2026-12-18 | Accepted | Use `{ returnDocument: "after" }` instead of `{ new: true }` | `new` is deprecated in Mongoose 9 (warning observed) |
| ADR-017 | 2026-12-18 | Accepted | The User Mongoose model maps BetterAuth's `user` collection and does not declare the email index; `USER_ADDITIONAL_FIELDS` is shared with the BetterAuth config | One users collection, no conflicting indexes |
| ADR-018 | 2026-12-18 | Accepted | API tokens are verified in-process with the jwt plugin's `auth.api.verifyJWT` instead of jose + remote JWKS | Same keys and iss/aud checks, no HTTP self-fetch, no cold-start penalty on serverless |
| ADR-019 | 2026-12-18 | Accepted | Protected user fields are overwritten (create) or rejected with 403 (update-user), never "stripped" | BetterAuth merges hook output into the original data, so deletes are silently ignored (verified by a failing test) |
| ADR-020 | 2026-12-18 | Accepted | `BETTER_AUTH_URL` = the client's public origin; Google redirect URI = `<client>/api/auth/callback/google` | The browser reaches auth only through the client rewrite; callback, cookie and JWT iss/aud must match that origin |
| ADR-021 | 2026-12-18 | Accepted | Sessions: 7-day expiry, refreshed daily; JWT: 15 min, memory-only on the client | Long-lived login that survives reloads; short-lived Bearer token limits damage if leaked |
| ADR-022 | 2026-12-18 | Accepted | Role middlewares load the caller by token subject (`_id`) and require the stored email to match; role/isVerified come only from that record | A token for a deleted/re-created account can't act; admin changes apply immediately; the role claim can't be trusted for authorization |
| ADR-023 | 2026-12-18 | Accepted | `GET /batches/:id/orders` and `GET /operator/stats` require a **verified** operator (owner's Segment 5 mapping); `GET /batches/mine` needs only the operator role | Owner's explicit authorization table. An unverified operator has no batches, so the dashboard shows the verification banner instead of stats |
| ADR-024 | 2026-12-18 | Accepted | Admins are created only by `npm run admin:promote -- <email>` on an existing account (shell access to the DB) | Sign-up and Google can never yield an admin; no seeded or invented credentials |
| ADR-025 | 2026-12-18 | Accepted | Not-yet-built endpoints are mounted with final guards and answer 501 `NOT_IMPLEMENTED`; batch ownership is a reusable `requireBatchOwner` guard (404 missing / 403 not yours) | The full authorization contract is enforceable and testable before each feature's logic exists |
| ADR-026 | 2026-12-18 | Accepted | Public batch responses omit `operatorEmail` | Contact data isn't catalogue data; owners and admins still get it |
| ADR-027 | 2026-12-18 | Accepted | Public `GET /crops` and `/crops/:id` show active crops only; admins use `GET /admin/crops` (all + `batchCount`) | "Public users can view active crops"; the admin table needs inactive ones and whether delete is possible |
| ADR-028 | 2026-12-18 | Accepted | Create/update bodies are strict zod objects: server-derived fields (`operatorEmail`, `availableKg`, `status`, `cropName`, …) are rejected with 400, not stripped | A client trying to set them gets a clear error and nothing is ever silently trusted |
| ADR-029 | 2026-12-18 | Accepted | Batch edits are one conditional aggregation-pipeline update; every client value is wrapped in `$literal` | No race with the settlement `$inc`; `availableKg` stays `totalKg − sold`; "$field" strings can't read other fields |
| ADR-030 | 2026-12-18 | Accepted | `deliveryCharge` may be 0 (free delivery); every other numeric field is a whole number ≥ 1 | Free delivery is a real case; the model already allowed 0 |
| ADR-031 | 2026-12-18 | Accepted | `GET /batches` returns `data: { batches, total, page, limit, totalPages, hasNextPage, hasPrevPage, query }` instead of `data: [] + meta` | The assignment specifies `{batches,total,page,totalPages}`; `query` echoes the cleaned-up filters so the UI can show and reset them |
| ADR-032 | 2026-12-18 | Accepted | Public list params: `page`/`limit` are lenient (bad → default, clamped to 24 / 1000); `sort`/`category`/`district` are whitelists (unknown → 400); empty = unset; repeated key → first value; unknown keys dropped | Catalogue URLs are hand-edited and shared, so paging must not break a page; whitelists are what keep field names and operators out of the query |
| ADR-033 | 2026-12-18 | Accepted | Listing indexes follow Equality → Sort and end with `_id`; `countDocuments` is skipped when the page proves the total | Measured: removes the in-memory sort over every open batch (10,001 → 18 keys); fewer queries for short/empty results |
| ADR-034 | 2026-12-18 | Accepted | Public batches carry `isSoldOut` (availableKg < minOrderKg) and `isOrderable` (open, not sold out, before harvest day); `available=true` uses the same rule. Sold-out open batches stay listed | Rule R3 means less than one minimum order cannot be bought; the order service (Segment 8) enforces it again server-side |
| ADR-035 | 2026-12-18 | Accepted | `db:check` reports stale indexes and drops them only with `--drop-stale` (never on `user`) | Replacing indexes otherwise leaves the old ones on Atlas; dropping stays an explicit owner action |

## Open decisions (need the owner's answer)
- **D4** Server host: Vercel (recommended) vs Render.
- **D5** Image upload: client → ImgBB with a public key vs a server proxy.
- **A1** Retry payment on the same order with a new tranId (recommended) vs. a new order each time.
- **D8** Which optional features (2–5).
