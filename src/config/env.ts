import "dotenv/config";
import { z } from "zod";

/**
 * Validated environment. The app reads configuration ONLY from here.
 * Values required for later segments (auth, payments, AI) are optional for now and
 * become required when their module is built.
 */
const csv = z
  .string()
  .transform((v) => v.split(",").map((s) => s.trim().replace(/\/+$/, "")).filter(Boolean));

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),

  SERVER_URL: z.url().default("http://localhost:5000"),
  CLIENT_URL: csv.default(["http://localhost:3000"]),

  MONGODB_URI: z
    .string({ error: "MONGODB_URI is required" })
    .min(1, "MONGODB_URI is required")
    .refine((v) => v.startsWith("mongodb://") || v.startsWith("mongodb+srv://"), {
      message: "MONGODB_URI must start with mongodb:// or mongodb+srv://",
    }),
  DB_NAME: z.string().min(1).default("krishihaat"),

  // BetterAuth. BETTER_AUTH_URL is the PUBLIC origin the browser uses for /api/auth, i.e. the CLIENT origin
  // (the client rewrites /api/auth/* to this server). OAuth callbacks and the JWT issuer/audience derive from it.
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url().transform((v) => v.replace(/\/+$/, "")),
  // Google OAuth is optional: without both values the Google provider is simply not enabled.
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),

  // SSLCommerz (sandbox unless SSLCOMMERZ_IS_LIVE=true). Optional: without both values the API still
  // starts, and POST /api/orders answers 503 PAYMENT_NOT_CONFIGURED. See docs/PAYMENTS.md.
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_IS_LIVE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),

  // Stripe Checkout (test mode with sk_test_…). Optional: without STRIPE_SECRET_KEY the Stripe gateway is off.
  // STRIPE_WEBHOOK_SECRET (whsec_…) enables POST /api/payments/stripe/webhook; the redirect flow works without it.
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  // Not used by the server (Stripe Checkout needs no key in the browser); accepted so an existing .env stays valid.
  STRIPE_PUBLISHABLE_KEY: z.string().optional(),
  // Which gateway NEW orders use. Empty → "stripe" when STRIPE_SECRET_KEY is set, otherwise "sslcommerz".
  // Existing orders always settle through the gateway they were opened with. See docs/PAYMENTS.md.
  PAYMENT_PROVIDER: z.preprocess((v) => (v === "" ? undefined : v), z.enum(["sslcommerz", "stripe"]).optional()),

  // Google Gemini (server only). Optional: without a key POST /api/ai/assistant answers 503 AI_UNAVAILABLE.
  // GEMINI_MODEL empty → "gemini-2.5-flash", with fallbacks on overload/quota (lib/gemini.ts).
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
});

const parsed = envSchema
  .superRefine((e, ctx) => {
    // Payment callbacks are built from SERVER_URL; a production server must use its public HTTPS URL.
    if (e.NODE_ENV !== "production") return;
    const local = /^https?:\/\/(localhost|127\.|0\.0\.0\.0|\[::1\])/i;
    if (!/^https:\/\//.test(e.SERVER_URL) || local.test(e.SERVER_URL)) {
      ctx.addIssue({ code: "custom", path: ["SERVER_URL"], message: "must be the deployed https:// URL of this server in production" });
    }
    // CORS, BetterAuth cookies/OAuth and the payment result redirects all use these: never localhost in production.
    e.CLIENT_URL.forEach((u, i) => {
      if (!/^https:\/\//.test(u) || local.test(u)) ctx.addIssue({ code: "custom", path: ["CLIENT_URL", i], message: "must be the deployed https:// client origin in production" });
    });
    if (!/^https:\/\//.test(e.BETTER_AUTH_URL) || local.test(e.BETTER_AUTH_URL)) {
      ctx.addIssue({ code: "custom", path: ["BETTER_AUTH_URL"], message: "must be the deployed https:// client origin in production" });
    }
  })
  .safeParse(process.env);

if (!parsed.success) {
  // Print variable NAMES and reasons only, never values.
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
    .join("\n");
  console.error(`[config] Invalid environment configuration:\n${issues}\nSee .env.example.`);
  process.exit(1);
}

export const env = parsed.data;
export const isProduction = env.NODE_ENV === "production";
