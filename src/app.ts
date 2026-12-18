import cors from "cors";
import express from "express";
import helmet from "helmet";
import { connectDB, isDBConnected } from "./config/db.js";
import { env } from "./config/env.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { notFound } from "./middlewares/notFound.js";
import { authHandler } from "./modules/auth/auth.routes.js";
import { PaymentController } from "./modules/payment/payment.controller.js";
import "./modules/registry.js";
import routes from "./routes/index.js";
import { sendResponse } from "./utils/sendResponse.js";

export const app = express();

// Vercel / Render sit behind one proxy hop (correct client IPs for rate limiting later).
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_URL,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// BetterAuth: mounted BEFORE the body parsers (it reads the raw body itself).
app.all("/api/auth/*splat", authHandler);

// Stripe webhook: the signature is checked over the RAW bytes, so it must come before express.json.
app.post("/api/payments/stripe/webhook", express.raw({ type: "application/json", limit: "1mb" }), PaymentController.stripeWebhook);

app.use(express.json({ limit: "100kb" }));
app.use(express.urlencoded({ extended: true, limit: "100kb" })); // SSLCommerz posts form data

app.get("/", (_req, res) => {
  sendResponse(res, { message: "KrishiHaat API is running", data: { docs: "/api/health" } });
});

/** Liveness + database readiness. No connection details are exposed. */
app.get("/api/health", async (_req, res) => {
  try {
    await connectDB();
  } catch {
    // reported below as "down"
  }
  const database = isDBConnected() ? "up" : "down";
  res.status(database === "up" ? 200 : 503).json({
    success: database === "up",
    message: database === "up" ? "OK" : "Database unavailable",
    data: { status: database === "up" ? "ok" : "degraded", database, uptime: Math.round(process.uptime()) },
  });
});

app.use("/api", routes);

app.use(notFound);
app.use(errorHandler);
