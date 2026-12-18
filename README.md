<div align="center">

# 🧺 KrishiHaat Server

**REST API for KrishiHaat: a farm-to-home harvest pre-order platform for Bangladesh**

Buyers pre-order this season's harvest by the kilo, straight from verified farmer groups, and pay before it is picked.

![Node](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-ESM-3178C6?logo=typescript&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209-47A248?logo=mongodb&logoColor=white)
![BetterAuth](https://img.shields.io/badge/Auth-BetterAuth%20%2B%20JWT-20583C)
![SSLCommerz](https://img.shields.io/badge/Payments-SSLCommerz%20sandbox-E3A21A)
![Gemini](https://img.shields.io/badge/AI-Google%20Gemini-8E75B2?logo=googlegemini&logoColor=white)

[Live API](#-links) · [Client repo](https://github.com/tanvir-hannan-anik/krishihaat) · [API reference](docs/API.md) · [Architecture](docs/ARCHITECTURE.md)

</div>

> **Status:** 🚧 In active development. Live links and test credentials will be added after deployment.

---

## 📌 Purpose
In Bangladesh, mangoes, lychees, aromatic rice, honey and river fish pass through 3–4 middlemen before they reach a city buyer. KrishiHaat replaces that chain with **pre-orders**:
- The farmer knows the demand and gets paid before harvest.
- The buyer gets traceable, fresh produce at a fair price.

This repository is the **backend**: authentication, business rules, payments, analytics and the AI assistant.

## 🔗 Links
| | |
|---|---|
| Live site | _to be added after deployment_ |
| Live API | _to be added after deployment_ |
| Client repository | https://github.com/tanvir-hannan-anik/krishihaat |
| Server repository | https://github.com/tanvir-hannan-anik/krishihaat_server |

## 🔐 Test accounts
| Role | Email | Password |
|---|---|---|
| Admin | _to be added_ | _to be added_ |
| Operator (verified) | _to be added_ | _to be added_ |
| User (buyer) | _to be added_ | _to be added_ |

## ✨ Key features
- **Three roles** (Buyer, Operator, Admin) with token- and role-based middlewares (`verifyToken`, `verifyUser`, `verifyOperator`, `verifyAdmin`).
- **BetterAuth** email/password and Google login with custom profile fields; the **JWT plugin** issues the Bearer tokens that protect the REST API.
- **Operator verification:** only admin-verified farmer groups can list harvest batches.
- **Harvest batch lifecycle:** `open → dispatched → delivered`, or `open → cancelled`. Every order follows automatically, and paid orders become *refund pending* on cancellation.
- **SSLCommerz payments:** server-side amount calculation, Validation API check, idempotent callbacks.
- **No overselling:** an atomic conditional `findOneAndUpdate` guarantees `availableKg` never goes below zero, even when two buyers pay for the last kilo at the same moment.
- **Server-side search, filter, sort and pagination** for harvest batches.
- **Analytics** with MongoDB aggregation pipelines for the operator and admin dashboards.
- **Moyna, the AI harvest assistant** (Google Gemini): answers buyer questions using the platform's real open batches and crops. The API key never leaves the server.

## 🏗️ Architecture
Feature-based modular Express app. Each module owns its routes, controller, service and Mongoose model.

```
src/modules/
├─ auth/      BetterAuth handler + sign-up guards
├─ user/      users (BetterAuth "user" collection)
├─ crop/      crop master data (admin CRUD)
├─ batch/     harvest batches, search/sort/paginate, status machine
├─ order/     pre-orders
├─ payment/   SSLCommerz init, validation, callbacks
├─ ai/        Gemini assistant
└─ admin/     verification + platform analytics
```
Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Endpoints: [docs/API.md](docs/API.md)

## 🗄️ Data model
Five application collections: `users`, `crops`, `batches`, `orders`, `payments`. BetterAuth also manages its own `session`, `account`, `verification` and `jwks` collections. See [docs/PRD.md](docs/PRD.md#4-data-exactly-5-app-collections).

## 🚀 Getting started
**Prerequisites:** Node.js ≥ 20.9, a MongoDB Atlas cluster, an SSLCommerz sandbox store, a Google OAuth client, and a Gemini API key.

```bash
git clone https://github.com/tanvir-hannan-anik/krishihaat_server.git
cd krishihaat_server
npm install
cp .env.example .env      # fill in your own values
npm run seed              # demo crops, batches, orders and test accounts
npm run dev               # http://localhost:5000/api/health
```

### Environment variables
See [`.env.example`](.env.example). Every secret (MongoDB, BetterAuth, Google, SSLCommerz, Gemini) is read from `.env` and validated at startup.

### Scripts
| Script | Description |
|---|---|
| `npm run dev` | Start in watch mode (`http://localhost:5000`) |
| `npm run build` | Production build to `dist/` |
| `npm start` | Run the production build |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:check` | Verify the DB connection, create any missing indexes and report stale ones (never drops unless you add `-- --drop-stale`) |
| `npm run seed` | Load demo data and test accounts _(coming soon)_ |

### Health check
`GET /api/health` → `200 { "data": { "status": "ok", "database": "up" } }`, or `503` when the database is unreachable.

## 📦 Packages
| Package | Purpose |
|---|---|
| `express` 5 | HTTP server and routing |
| `mongoose` 9 | MongoDB models, validation, aggregation |
| `zod` 4 | Request and environment validation |
| `helmet` | Security headers |
| `cors` | Cross-origin access for the client |
| `dotenv` | Loads `.env` in development |
| dev: `typescript`, `tsx`, `tsup`, `@types/*` | Type safety, dev runner, production bundle |

Coming in later milestones: `better-auth`, `@better-auth/mongo-adapter`, `jose`, `express-rate-limit`, `sslcommerz-lts`, `@google/genai`.

## 📄 License
Built as an assessment project for Programming Hero (Assignment 10). Photos: Pexels (free licence).
