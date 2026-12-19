# CLAUDE.md: KrishiHaat Server

Working context for AI assistants and contributors. Read this first, then `docs/PROGRESS.md`.

## What this is
The Express API for **KrishiHaat**, a farm-to-home harvest pre-order platform (Programming Hero Assignment 10). The client is a separate repo (`krishihaat`, Next.js). **Never put client code or client docs here.**

## Read before changing anything
| Doc | Use it for |
|---|---|
| `docs/PRD.md` | What the server must guarantee (data model, rules, challenges) |
| `docs/ARCHITECTURE.md` | Folder layout, request pipeline, auth design, payment flow, deployment |
| `docs/API.md` | Every endpoint and its guards. **Spec rows are fixed** |
| `docs/AUTH-SETUP.md` | BetterAuth/Google URLs, Google Cloud Console steps, auth env vars |
| `docs/PAYMENTS.md` | Order + payment flow (Stripe Checkout and SSLCommerz), trust model, states, setup and testing |
| `docs/DATABASE.md` | Collections, field rules, indexes, rule-enforcement map |
| `docs/CONVENTIONS.md` | Response/error envelope, error codes, naming, commits |
| `docs/DECISIONS.md` | ADRs + open decisions; add one when you change direction |
| `docs/PROGRESS.md` | Segment log, commit count, next step |

## Hard rules
- Feature modules in `src/modules/<name>/` with `*.routes.ts → *.controller.ts → *.service.ts → *.model.ts`. Only services touch models.
- The 5 spec collections `user` (BetterAuth), `crops`, `batches`, `orders`, `payments`, plus `photos` (ADR-055). No new collections without an ADR.
- Never trust the client for amounts, emails, roles or status. Scope by `req.user.email`.
- `availableKg` only changes through the atomic conditional update in the payment settlement.
- Secrets only from `src/config/env.ts` (zod-validated). Never commit `.env`. Never invent credentials.
- BetterAuth handler is mounted **before** `express.json()`. ESM only.
- BetterAuth hooks **merge** their output (deletes are ignored): overwrite protected fields or throw `APIError`, never strip them.
- Don't delete existing code without the owner's approval.

## Commands
```
npm run dev        # tsx watch src/server.ts  (http://localhost:5000)
npm run build      # tsup → dist/
npm start          # node dist/server.js
npm run typecheck  # tsc --noEmit
npm run db:check   # connect + create missing indexes (never drops) + report
npm run seed       # idempotent demo data + test accounts (needs SEED_* in .env; production: -- --yes)
npm run admin:promote -- <email>   # make an existing account admin
```
- Relative imports need `.js` suffixes. Use `{ returnDocument: "after" }`, not `{ new: true }`.
- No local MongoDB is installed here. For throwaway tests, start `mongodb-memory-server` from the scratchpad (never add it to this repo).

## Update protocol (every segment)
1. Update `docs/PROGRESS.md` (row + commit count + next).
2. Update `docs/API.md` / `ARCHITECTURE.md` if contracts or structure changed.
3. Record new decisions in `docs/DECISIONS.md`.
4. Tick items in the workspace `REQUIREMENTS-CHECKLIST.md` (not committed).
