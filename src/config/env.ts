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

  // Segment 17 (Gemini)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().optional(),
});

const parsed = envSchema
  .superRefine((e, ctx) => {
    // Payment callbacks are built from SERVER_URL; a production server must use its public HTTPS URL.
    if (e.NODE_ENV === "production" && !/^https:\/\//.test(e.SERVER_URL)) {
      ctx.addIssue({ code: "custom", path: ["SERVER_URL"], message: "must be the deployed https:// URL of this server in production" });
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
