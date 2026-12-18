import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { jwt } from "better-auth/plugins";
import mongoose from "mongoose";
import { connectDB } from "../config/db.js";
import { env, isProduction } from "../config/env.js";
import { authBeforeHook, userDatabaseHooks } from "../modules/auth/auth.hooks.js";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../modules/auth/auth.validation.js";
import { USER_ADDITIONAL_FIELDS } from "../modules/user/user.constants.js";

/**
 * BetterAuth for KrishiHaat.
 *
 * - Database: the SAME MongoClient as Mongoose (one pool, transactions on Atlas replica sets).
 * - baseURL: the CLIENT origin. The browser reaches /api/auth/* through the Next.js rewrite,
 *   so session cookies are first-party on the client domain and survive reloads.
 * - JWT plugin: issues short-lived tokens (GET /api/auth/token) for the Express API.
 *   Express verifies them in-process with auth.api.verifyJWT (see middlewares/verifyToken.ts).
 */
function createAuth(db: mongoose.mongo.Db, client: mongoose.mongo.MongoClient) {
  const googleEnabled = Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
  if (!googleEnabled) console.warn("[auth] GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET not set: Google login disabled");

  return betterAuth({
    appName: "KrishiHaat",
    baseURL: env.BETTER_AUTH_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: env.CLIENT_URL,
    database: mongodbAdapter(db, { client }),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      autoSignIn: true, // register → signed in → straight to the dashboard
    },

    socialProviders: googleEnabled
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID!,
            clientSecret: env.GOOGLE_CLIENT_SECRET!,
            prompt: "select_account",
          },
        }
      : {},

    account: {
      // Lets someone who registered with email later "Continue with Google" for the same,
      // Google-verified address; the existing role is kept.
      accountLinking: { enabled: true, trustedProviders: ["google"] },
    },

    user: { additionalFields: USER_ADDITIONAL_FIELDS },

    session: {
      expiresIn: 60 * 60 * 24 * 7, // 7 days
      updateAge: 60 * 60 * 24, // sliding: refreshed at most once a day while in use
    },

    rateLimit: {
      enabled: isProduction,
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 10 },
        "/sign-up/email": { window: 60, max: 5 },
      },
    },

    advanced: {
      // Requests arrive through the Next.js / Vercel proxy.
      ipAddress: { ipAddressHeaders: ["x-forwarded-for", "x-real-ip"] },
    },

    hooks: { before: authBeforeHook },
    databaseHooks: { user: userDatabaseHooks },

    plugins: [
      jwt({
        jwt: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          expirationTime: "15m",
          definePayload: ({ user }) => ({
            id: user.id,
            email: user.email,
            name: user.name,
            role: (user as { role?: string }).role ?? "user",
          }),
        },
      }),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * BetterAuth needs a live Db handle, so it is created lazily after the (cached) Mongo connection.
 * Cached on globalThis so warm serverless invocations reuse it.
 */
const cache = globalThis as unknown as { __krishihaatAuth?: Promise<Auth> };

export function getAuth(): Promise<Auth> {
  cache.__krishihaatAuth ??= connectDB()
    .then(() => createAuth(mongoose.connection.db!, mongoose.connection.getClient()))
    .catch((err: unknown) => {
      cache.__krishihaatAuth = undefined;
      throw err;
    });
  return cache.__krishihaatAuth;
}
