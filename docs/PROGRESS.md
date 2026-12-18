# Progress Log (server)

Update at the end of every segment: what changed, commits made, what is next. The master requirement checklist lives at the workspace root (`../REQUIREMENTS-CHECKLIST.md`) and is not committed.

**Meaningful commits: 13 / 12** (Segments 2–4 + startup fix, pushed 2026-12-18)

| Segment | Date | Scope | Server outcome | Commits |
|---|---|---|---|---|
| 1 | 2026-12-18 | Audit | Repo found empty (no commits) | 0 |
| 2 | 2026-12-18 | Architecture | Docs: ARCHITECTURE, API, CONVENTIONS, DECISIONS, PRD, CLAUDE.md, README, `.env.example`, `.gitignore` | 0 |
| 3 | 2026-12-18 | DB + foundation | ESM TS project (Express 5, Mongoose 9, zod 4, helmet, cors); zod env; cached DB connection; error pipeline; validateRequest; notFound; requireDB; health; 5 models with indexes and integrity hooks; order/batch rule helpers; `db:check`; Vercel entry; DATABASE.md. **Verified:** typecheck, build, 45 DB/rule checks on a real replica set, HTTP probes (health, 404, bad JSON, CORS, headers), production mode with the DB down leaks nothing | see below |

| 4 | 2026-12-18 | Authentication | Owner's Atlas URI verified (`db:check`: connected, 5 collections + indexes). BetterAuth 1.7.30 in Express (`lib/auth.ts`, mongo adapter on the shared client, email/password + Google, jwt plugin, 7-day sessions, rate limits in production); sign-up/update-user hooks (role sanitising, operator farmName, protected fields → 403); `verifyToken` (in-process `verifyJWT`), `verifyUser/Operator/Admin`, `requireVerifiedOperator`; `GET /api/users/me`; AUTH-SETUP.md (Google Console guide). **Verified:** 44 server auth checks + 30 client↔server e2e checks (see client PROGRESS) | see below |
| 4 (fix) | 2026-12-18 | Startup bug | Express 5 hands `listen` errors to the callback: with the port in use, the server printed "listening" and hung. Now it prints a clear EADDRINUSE message and exits 1 | – |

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

## Next (Segment 5)
- Per the segment plan: crop module (admin CRUD + public list) on top of the auth guards.
- Owner: register the Google redirect URI (AUTH-SETUP.md §2) and try Google sign-in in a browser.

## Known risks / spikes
- Set-Cookie through the rewrite: verified locally; the Vercel rewrite and the live Google round trip are still to verify.
- ~~Self-fetch of JWKS on serverless cold start~~: resolved by in-process `verifyJWT` (ADR-018).
- Exact Gemini model id and free-tier limits (Segment 17).
