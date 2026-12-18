# Postman collection

`KrishiHaat.postman_collection.json` exercises the Segment 6 crop and batch endpoints (happy paths plus 401/403/400/409 cases) and, in folder **3**, the Segment 7 public batch discovery: search + filters + sort + paging, page overlap, lenient paging, empty results, whitelisted sorts. Folder 3 needs no token and its checks hold on any data, but it is more useful with a few open batches in the database. Folder **4** covers orders and payments: placing an order returns 503 `PAYMENT_NOT_CONFIGURED` until the SSLCommerz credentials are set (docs/PAYMENTS.md), then 201 with a `gatewayUrl` that the run logs to the console so you can pay with a sandbox test card. Folder **5** covers the operator and admin workflows: batch status lifecycle (valid and invalid transitions, wrong roles), the buyer list, operator and admin stats with chart data, user filters and admin batches; it creates its own crop and batches and deletes them at the end. Folder **6** covers the Gemini Harvest Assistant: 401/403 for the wrong caller, 400 for invalid input, and a real question as the buyer (200 with a grounded answer; 503 `AI_UNAVAILABLE` without `GEMINI_API_KEY`, 429 when the free tier is busy).

1. Start the server locally (`npm run dev`, port 5000).
2. Register three accounts on the client (or via `POST /api/auth/sign-up/email`): a buyer, an operator, and one more that becomes the admin.
3. Promote the admin: `npm run admin:promote -- <admin email>`. Verify the operator with `PATCH /api/admin/users/:id/verify` (or the admin UI later).
4. Import the collection into Postman. In the collection's **Variables**, fill `adminEmail`/`adminPassword`, `operatorEmail`/`operatorPassword`, `userEmail`/`userPassword` with the accounts you created. Nothing is pre-filled: never commit real credentials.
5. Run the collection in order (Collection Runner). Folder **0** signs in each role and stores a 15-minute API token; re-run it if tokens expire.

`baseUrl` defaults to `http://localhost:5000` and `clientUrl` (sent as `Origin`, which BetterAuth checks) to `http://localhost:3000`.

CLI: `npx newman run docs/postman/KrishiHaat.postman_collection.json --env-var adminEmail=… --env-var adminPassword=…` (and the other four).
