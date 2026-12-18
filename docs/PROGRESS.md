# Progress Log (server)

Update at the end of every segment: what changed, commits made, what is next. The master requirement checklist lives at the workspace root (`../REQUIREMENTS-CHECKLIST.md`) and is not committed.

**Meaningful commits: 41 / 12** (Segments 2–9; Segment 9 committed 2026-12-18)

| Segment | Date | Scope | Server outcome | Commits |
|---|---|---|---|---|
| 1 | 2026-12-18 | Audit | Repo found empty (no commits) | 0 |
| 2 | 2026-12-18 | Architecture | Docs: ARCHITECTURE, API, CONVENTIONS, DECISIONS, PRD, CLAUDE.md, README, `.env.example`, `.gitignore` | 0 |
| 3 | 2026-12-18 | DB + foundation | ESM TS project (Express 5, Mongoose 9, zod 4, helmet, cors); zod env; cached DB connection; error pipeline; validateRequest; notFound; requireDB; health; 5 models with indexes and integrity hooks; order/batch rule helpers; `db:check`; Vercel entry; DATABASE.md. **Verified:** typecheck, build, 45 DB/rule checks on a real replica set, HTTP probes (health, 404, bad JSON, CORS, headers), production mode with the DB down leaks nothing | see below |

| 4 | 2026-12-18 | Authentication | Owner's Atlas URI verified (`db:check`: connected, 5 collections + indexes). BetterAuth 1.7.30 in Express (`lib/auth.ts`, mongo adapter on the shared client, email/password + Google, jwt plugin, 7-day sessions, rate limits in production); sign-up/update-user hooks (role sanitising, operator farmName, protected fields → 403); `verifyToken` (in-process `verifyJWT`), `verifyUser/Operator/Admin`, `requireVerifiedOperator`; `GET /api/users/me`; AUTH-SETUP.md (Google Console guide). **Verified:** 44 server auth checks + 30 client↔server e2e checks (see client PROGRESS) | see below |
| 4 (fix) | 2026-12-18 | Startup bug | Express 5 hands `listen` errors to the callback: with the port in use, the server printed "listening" and hung. Now it prints a clear EADDRINUSE message and exits 1 | – |
| 5 | 2026-12-18 | Role-based authorization | Every API route mounted with its final guard (crop, batch, operator, order, payment, admin, ai). Role middlewares load the caller by token subject + email match; role/isVerified only from the DB (ADR-022). `verifyVerifiedOperator` chain; `requireBatchOwner` (404/403); buyer reads scoped by token email; admin users/verify (strict body)/batches/payments; public crops + batch reads (no `operatorEmail`); not-yet-built logic → 501 `NOT_IMPLEMENTED` (ADR-025); `npm run admin:promote` (ADR-024). **Verified:** typecheck, build, 82-check authorization suite on the real app + in-memory replica set (21 protected routes × 7 bad-token kinds → 401; 21 routes × 4 roles; unverified operator; live unverify; cross-buyer; cross-operator; profile escalation; deleted account) | 9 |
| 6 | 2026-12-18 | Crop + core batch APIs | Crop CRUD (strict zod bodies, case-insensitive duplicate check, activate/deactivate, in-use delete guard), public active-only crop reads, `GET /admin/crops` with `batchCount`; batch create (crop + operator data from the DB, future harvest date, whole positive numbers), public list with search/filter/sort/pagination (Challenges 1 + 3), atomic owner/open-only update with `totalKg ≥ sold` and recomputed `availableKg`, delete guarded by paid orders. Postman collection + README. **Verified:** typecheck, build, 110-check endpoint suite, Segment 5 authz suite still 82/82, Postman collection via Newman 27 requests / 28 assertions / 0 failed | 3 |
| 7 | 2026-12-18 | Batch discovery | `GET /batches` returns `{ batches, total, page, limit, totalPages, hasNextPage, hasPrevPage, query }` (ADR-031). Search (title or crop name) + category + district + 4 whitelisted sorts + paging, all in MongoDB. `page`/`limit` lenient, whitelists 400, empty params = unset, unknown keys dropped (ADR-032). Indexes rebuilt Equality → Sort with the `_id` tiebreak: page reads went from 10,001 keys + in-memory sort to 18 keys (explain, DATABASE.md); count skipped when the page proves the total (ADR-033). `isSoldOut` / `isOrderable` on public batches; `available=true` uses the same rule (ADR-034). `db:check` reports stale indexes, `--drop-stale` drops them (ADR-035). Tests: 56 discovery checks against an in-memory oracle, Segment 6 suite 110/110 and authz 82/82 re-run, Newman 38 requests / 80 assertions / 0 failed | 5 |
| 8 | 2026-12-18 | Orders + SSLCommerz | `POST /orders` (strict body, server pricing + buyer identity, ৳10–৳500k, pending/unpaid, unguessable tranId, session init; 503 without credentials). Own SSLCommerz client (init, Validation API, query by tran_id; timeouts). Success/fail/cancel/IPN callbacks: Validation API decides; one transaction = VALID payment + atomic `$inc` (Challenge 4) + order change; sold out → cancelled/refund_pending with the VALID payment kept; idempotent (partial unique index + unpaid/pending conditions); network failure changes nothing; `verify-payment` recovery. Payment records keep bank tran id, card, gateway status, reason. Production requires https `SERVER_URL`. ADR-036–041, docs/PAYMENTS.md. Tests: 81 checks × 3 runs against a fake gateway at the fetch boundary (incl. 30-buyer race, 20-callback storm), Segment 5–7 suites re-run (82/110/56), Newman 49 requests / 94 assertions / 0 failed | 5 |
| 9 | 2026-12-18 | Operator + admin workflows, analytics | `PATCH /batches/:id/status`: open → dispatched/cancelled, dispatched → delivered; owner + verified only; one transaction (conditional batch update + order cascade; cancel → confirmed orders cancelled/refund_pending, pending cancelled; payments untouched, nothing marked refunded; ADR-043). `GET /batches/:id/orders` buyer list + summary. `GET /operator/stats`, `GET /admin/stats` (+ revenue-by-category and orders-per-month charts, ADR-044), admin users `role`/`verified` filters, admin batches, payment totals: all from aggregation pipelines with one revenue rule (VALID + order still paid, ADR-042). Shared `utils/transaction`. Fix: a batch with refund-pending orders can no longer be deleted (ADR-045). Tests: 65 workflow checks (guards, every transition, cascades, concurrent changes vs. payments, cross-operator, verify/unverify, aggregation figures vs. independent sums, index use), Segment 5–8 suites re-run (82/110/56/81), Newman 82 requests / 153 assertions / 0 failed | 6 |

## Suggested commits for Segments 2–3 (on approval)
1. `docs: add architecture, API contract, PRD and project context`
2. `chore: scaffold ESM TypeScript Express 5 project`
3. `feat(config): add validated env config and cached MongoDB connection`
4. `feat(core): add centralized error handling, request validation and health check`
5. `feat(db): add user, crop, batch, order and payment models with indexes`
6. `feat(rules): add batch and order business-rule helpers`
7. `chore(db): add db:check index script and Vercel entry`

## Suggested commits for Segment 4
8. `feat(auth): integrate BetterAuth with MongoDB adapter, Google OAuth and JWT plugin`
9. `feat(auth): validate sign-up and block role/verification escalation in hooks`
10. `feat(auth): add JWT verification and role/verified-operator middlewares`
11. `feat(user): add GET /users/me profile endpoint`
12. `docs(auth): add auth setup guide and update architecture/API docs`

## Segment 5 commits
14. `feat(auth): load role by token subject and harden verified-operator guard`
15. `feat(core): add 501 placeholder handler for guarded routes not built yet`
16. `feat(batch): add public batch reads, operator list and ownership guard`
17. `feat(crop): add public crop reads with admin-only write routes`
18. `feat(order): add buyer-scoped order and payment history routes`
19. `feat(admin): add user verification and platform read routes`
20. `feat(api): mount AI routes and every module under /api`
21. `feat(scripts): add admin:promote script for creating admins`
22. `docs: document authorization matrix, admin creation and ADRs 022–026`

## Segment 6 commits
23. `feat(crop): implement admin crop CRUD with active-only public reads`
24. `feat(batch): implement batch create, update, delete and the public catalogue query`
25. `docs: document crop and batch APIs, ADRs 027-030 and a Postman collection`

## Segment 7 commits
26. `perf(batch): add sort-ordered catalogue indexes that include the _id tiebreak`
27. `feat(scripts): report stale indexes in db:check with an opt-in --drop-stale`
28. `feat(batch): parse catalogue queries with lenient paging and whitelisted filters`
29. `feat(batch): return the paged catalogue shape with sold-out flags and fewer count queries`
30. `docs: document batch discovery, query plans and ADRs 031-035`

## Segment 8 commits
31. `feat(payment): add an SSLCommerz v4 client with timeouts and typed gateway errors`
32. `fix(batch): align the isSoldOut virtual with the one-minimum-order rule`
33. `feat(payment): settle validated payments atomically with idempotent callbacks`
34. `feat(order): place pre-orders with server pricing and an SSLCommerz session`
35. `docs: document the payment flow, trust model, sandbox setup and ADRs 036-041`

## Segment 9 commits
36. `refactor(core): share one MongoDB transaction helper`
37. `feat(payment): add sales aggregations with a single revenue rule`
38. `fix(batch): keep batches with refund-pending orders from being deleted`
39. `feat(batch): add the status lifecycle with order cascade, buyer list and operator stats`
40. `feat(admin): add platform stats with chart datasets, user filters and payment totals`
41. `docs: document operator and admin workflows, analytics and ADRs 042-045`

## Owner action: SSLCommerz sandbox (pending, site unreachable on 2026-12-18)
- Follow docs/PAYMENTS.md §1: register a sandbox store, put `SSLCOMMERZ_STORE_ID` / `SSLCOMMERZ_STORE_PASSWORD` in `.env`, restart, pay once with a test card (§1 "Testing a sandbox transaction").

## Owner action after deploying Segment 7
- Against the production URI: `npm run db:check` (builds the 7 new batch indexes), check that it lists the 4 old ones as stale, then `npm run db:check -- --drop-stale`.

## Next (Segment 10)
- Per the plan: the next segment in the plan (client data layer / remaining buyer endpoints such as `GET /orders/my/stats`).
- Open decision A1 (retry payment on a failed order with a new tranId) is still open; today a failed order stays failed and the buyer places a new order.
- Known dev-only issue: on a brand-new database, the first BetterAuth sign-up can fail with a MongoDB `WriteConflict` ("catalog changes") while Mongoose autoIndex builds the `user` indexes. Production is unaffected (autoIndex off; run `npm run db:check` once before the first sign-up). Fix candidate: `connectDB` awaits model `init()` outside production.
- Owner: register the Google redirect URI (AUTH-SETUP.md §2) and try Google sign-in in a browser.

## Known risks / spikes
- Set-Cookie through the rewrite: verified locally; the Vercel rewrite and the live Google round trip are still to verify.
- ~~Self-fetch of JWKS on serverless cold start~~: resolved by in-process `verifyJWT` (ADR-018).
- Exact Gemini model id and free-tier limits (Segment 17).
