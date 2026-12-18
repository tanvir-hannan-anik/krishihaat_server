# KrishiHaat Server: Conventions

## API responses

**Success**
```json
{ "success": true, "message": "Batches retrieved", "data": [ ... ], "meta": { "page": 1, "limit": 9, "total": 31, "totalPages": 4 } }
```
- `meta` is only present for lists that support paging or totals.
- **Exception:** the public catalogue `GET /batches` returns its paging inside `data` as `{ batches, total, page, limit, totalPages, hasNextPage, hasPrevPage, query }`, the shape the assignment specifies (ADR-031).
- Public list queries: a bad `page`/`limit` falls back to a safe value; a value outside a whitelist (`sort`, `category`, `district`) is a 400. Clients never pass field names: sort keys map to fixed sort specs on the server.
- The only helper that builds this envelope is `sendResponse(res, { statusCode, message, data, meta })`.

**Error**
```json
{ "success": false, "message": "Only 120 kg left in this batch", "errorCode": "INSUFFICIENT_STOCK", "errors": [ { "path": "quantityKg", "message": "Max 120" } ] }
```
- `errors[]` is only present for validation failures. `stack` is only included outside production.

| HTTP | errorCode | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | zod failure (body, query, params) |
| 400 | `INVALID_ID` | malformed ObjectId |
| 401 | `UNAUTHORIZED` | missing, invalid or expired Bearer token |
| 403 | `FORBIDDEN` | wrong role / not the owner |
| 403 | `OPERATOR_NOT_VERIFIED` | unverified operator on a batch write |
| 404 | `NOT_FOUND` | resource or unknown route |
| 409 | `DUPLICATE` | unique key (crop name, email) |
| 409 | `CROP_IN_USE` · `BATCH_HAS_ORDERS` · `INVALID_STATUS_TRANSITION` · `BATCH_NOT_EDITABLE` | business-rule conflicts |
| 409 | `BATCH_NOT_ORDERABLE` · `INSUFFICIENT_STOCK` | ordering rules |
| 400 | `AMOUNT_OUT_OF_RANGE` | order total outside SSLCommerz's ৳10–৳500,000 |
| 429 | `RATE_LIMITED` · `AI_RATE_LIMITED` | our limiter / Gemini quota on every model |
| 502 | `PAYMENT_GATEWAY_ERROR` | SSLCommerz failure |
| 503 | `AI_UNAVAILABLE` · `PAYMENT_NOT_CONFIGURED` · `SERVICE_UNAVAILABLE` | Gemini down or not configured · SSLCommerz credentials missing · database unreachable |
| 503 | `PAYMENT_NOT_CONFIGURED` | SSLCommerz credentials not set on the server |
| 501 | `NOT_IMPLEMENTED` | route mounted with its final guards, logic not built yet (`notImplemented()`); not logged as an error |
| 500 | `INTERNAL_ERROR` | everything else (message is generic in production) |

## Code
- **Files:** `<feature>.<layer>.ts`, e.g. `batch.service.ts`, `batch.validation.ts`. Folders are kebab-case.
- **Exports:** named exports. Each controller and service exposes an object (`export const BatchService = { ... }`).
- **Controllers** never touch models. **Services** never touch `req` or `res`.
- **Errors:** `throw new ApiError(409, "CROP_IN_USE", "This crop is used by 3 batches")`. No `res.status(...)` in services.
- **Async:** Express 5 forwards rejected promises, so there is no `catchAsync` wrapper.
- **Validation:** one zod schema per endpoint in `<feature>.validation.ts`, applied through `validateRequest({ body, query, params })`.
- **Constants:** enums live in `constants/enums.ts`; no magic strings in services.
- **Imports:** relative imports end in `.js` (`import { env } from "../config/env.js"`).
- **Rules:** business rules that need context (who, when, how much) go in `<feature>.rules.ts` as pure functions that throw `ApiError`. Services call them before writing.
- **Updates:** `findOneAndUpdate` uses `{ returnDocument: "after", runValidators: true }`; never `{ new: true }` (deprecated in Mongoose 9).
- **Stock:** never read `availableKg`, change it in JS and save it back. Only the atomic conditional `$inc` is allowed.
- **Money:** integer BDT (`Number`). Round with `Math.round` before comparing with the SSLCommerz amount.
- **Dates:** stored as UTC `Date`. "Harvest date not passed" compares to the start of today in Asia/Dhaka.
- **Regex search:** user input always goes through `escapeRegex`.
- **Logging:** `console.info/warn/error` with a `[module]` prefix. Never log tokens, passwords or full gateway payloads.

## Data
- Field names exactly as in the assignment (camelCase); enum values exactly as in the spec (`'open'`, `'refund_pending'`, `'VALID'`).
- Mongoose collection names: `crops`, `batches`, `orders`, `payments`; users map to `user`.
- `timestamps: { createdAt: true, updatedAt: true }` on all app models.

## Git
- **Conventional Commits:** `feat(batch): add server-side search and sort`, `fix(payment): …`, `docs: …`, `chore: …`, `refactor(order): …`.
- One logical change per commit. These count toward the ≥ 12 meaningful server commits; never squash-merge.
- Never commit `.env`. The attribution trailer is added per the session rules.
