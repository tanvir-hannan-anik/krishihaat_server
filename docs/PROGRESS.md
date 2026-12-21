# Progress Log (server)

Update at the end of every segment: what changed, commits made, what is next. The master requirement checklist lives at the workspace root (`../REQUIREMENTS-CHECKLIST.md`) and is not committed.

**Meaningful commits: 51 / 12** (Segments 2–10 + the Segment 14 Stripe gateway, committed 2026-12-18)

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
| 10 | 2026-12-18 | Gemini AI, seed, backend QA, production readiness | `POST /api/ai/assistant` (buyers; `/ai/chat` alias): own Gemini REST client with a model fallback chain and 55 s budget (ADR-049), per-question DB snapshot of active crops + orderable batches, `[#n]` references swapped for DB records (ADR-048), contact details redacted, per-buyer limits 6/min + 50/day after validation, friendly 429/503 (ADR-050). `npm run seed`: 6 accounts (passwords from `SEED_*`), 10 crops, 13 batches in every state, paid / refund-pending / failed / cancelled orders with consistent payments, all flagged `isDemo` (ADR-046/047), create-if-missing + one transaction per batch. Production: https, non-localhost `SERVER_URL` / `CLIENT_URL` / `BETTER_AUTH_URL` enforced (ADR-051); dev server waits for indexes before listening (first-sign-up WriteConflict). Complete README. **Verified:** Segment 10 suite 33/33 (seed twice + consistency, AI with fake Gemini incl. failures / fallbacks / limits, 13-step journey, DB errors), authz 83 + S6 110 + S7 56 + S8 81 + S9 65, Newman 89 requests / 162 assertions / 0 failed, production-mode probe (startup URL checks, DB down → clean 503, no stack, CORS, headers), real Gemini calls answered with grounded data in 2–3 s. SSLCommerz still unverified against the real sandbox (no credentials) | 6 |
| 14 (server part) | 2026-12-18 | Stripe Checkout gateway | Owner asked to switch to Stripe (SSLCommerz sandbox unreachable). `stripe` SDK; `lib/stripe.ts` (Checkout Session create/retrieve/expire, webhook signature, errors → `GatewayError`); `PAYMENT_PROVIDER` / `STRIPE_SECRET_KEY` / `STRIPE_WEBHOOK_SECRET` (optional); `gateway` + `gatewaySessionId` on orders, `gateway` on payments; shared `payment.settlement.ts`; `GET /payments/stripe/success|cancel`, signed `POST /payments/stripe/webhook`; verify-payment re-reads Stripe sessions; SSLCommerz callbacks cannot touch Stripe orders. ADR-052–054, PAYMENTS.md §6. **Verified:** typecheck, build, 29-check Stripe flow suite against a fake Stripe API on an in-memory replica set, real SDK error mapping (invalid key → NOT_CONFIGURED). Not yet run against real Stripe test mode (needs the owner's key) | 3 |
| 14 (cont.) | 2026-12-18 | AI prompt follows the gateway | Moyna's system instruction is built per request and names the gateway new orders use (Stripe or SSLCommerz, `activeGateway()`), so she no longer tells buyers to pay with SSLCommerz when Stripe is active. Verified in the client's browser suite with real Gemini answers | 1 |
| 14 (cont.) | 2026-12-19 | Photo storage + AI for operators and admins | `modules/photo` (upload and read, ADR-055); `/ai/batch-description`, `/ai/operator-advice`, `/ai/crop-description` (ADR-056); `/operator/price-hint`; image links up to 2048 characters. 25 endpoint checks on an in-memory MongoDB, with real Gemini answers. Run `npm run db:check` on the live database after deploying (new `photos` index) | 52–56 |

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

## Segment 10 commits
42. `feat(ai): add a Gemini REST client with model fallbacks and timeouts`
43. `feat(ai): add the grounded Harvest Assistant for buyers`
44. `feat(seed): add idempotent demo data with flagged demo orders and payments`
45. `fix(config): require deployed https URLs in production`
46. `fix(server): build indexes before listening in development`
47. `docs: complete the server README and document AI, seed and ADRs 046-051`
48. `feat(payment): add a Stripe Checkout client and gateway selection`
49. `feat(payment): settle Stripe Checkout through redirects and a signed webhook`
50. `docs(payment): document the Stripe gateway and ADRs 052-054`
51. `fix(ai): name the active payment gateway in Moyna's instructions`

## Owner action: seed data
- Add `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_OPERATOR_PASSWORD`, `SEED_USER_PASSWORD` to `.env` (own passwords), then `npm run db:check` and `npm run seed` (production: `-- --yes`). Put the test accounts in the README after deployment.

## Owner action: Stripe test key (needed to finish the payment test)
- PAYMENTS.md §6.1: put `STRIPE_SECRET_KEY=sk_test_…` in `.env` (Dashboard → Developers → API keys, test mode), restart, pay once with `4242 4242 4242 4242`. Optional locally / required in production: `STRIPE_WEBHOOK_SECRET` (§6.1 step 5).

## SSLCommerz sandbox: verified 2026-12-21 and selected locally (`PAYMENT_PROVIDER=sslcommerz`)
- Owner's sandbox credentials work. Full run on an isolated server + in-memory DB: paid → `confirmed`/`paid`, stock 100 → 90 kg, `VALID` record; cancelled and failed → order `failed`, `CANCELLED` / `FAILED` record, stock unchanged.
- Owner chose SSLCommerz for new orders locally (2026-12-21); the deployed API uses Stripe because the sandbox is unreachable from Vercel (ADR-057). IPN is untested (needs a public https `SERVER_URL`).

## Owner action after deploying Segment 7
- Against the production URI: `npm run db:check` (builds the 7 new batch indexes), check that it lists the 4 old ones as stale, then `npm run db:check -- --drop-stale`.

## Next (Segment 11: client)
- Server is feature-complete for the assignment; the next phase is the client (data layer, pages, dashboards, payment result pages, assistant UI).
- Open: decision A1 (retry a failed payment with a new tranId), D4 (host), the optional `/ai/batch-description` (501), buyer stats endpoint `GET /orders/my/stats` (not mounted; the client can derive it from `/orders/my` or it is added with the buyer dashboard).
- Cleanup candidate (needs approval): `jose` is a dependency but unused (BetterAuth verifies JWTs in-process).
- Owner: register the Google redirect URI (AUTH-SETUP.md §2) and try Google sign-in in a browser.

## Known risks / spikes
- Set-Cookie through the rewrite: verified locally; the Vercel rewrite and the live Google round trip are still to verify.
- ~~Self-fetch of JWKS on serverless cold start~~: resolved by in-process `verifyJWT` (ADR-018).
- ~~Exact Gemini model id~~: measured in Segment 10 (ADR-049). Free-tier limits change; the per-buyer limiter and fallback chain cover bursts, Google's 429 maps to `AI_RATE_LIMITED`.
