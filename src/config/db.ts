import mongoose from "mongoose";
import { env, isProduction } from "./env.js";

mongoose.set("strictQuery", true);
// Build indexes automatically in development. In production run `npm run db:check`
// once after deploying schema changes; it creates missing indexes and never drops any.
mongoose.set("autoIndex", !isProduction);

type Cache = { promise: Promise<typeof mongoose> | null };

/** Cached on globalThis so warm serverless invocations reuse one connection. */
const globalCache = globalThis as unknown as { __krishihaatMongo?: Cache };
const cache: Cache = (globalCache.__krishihaatMongo ??= { promise: null });

let listenersAttached = false;

function attachListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  mongoose.connection.on("connected", () => console.info("[db] connected"));
  mongoose.connection.on("disconnected", () => console.warn("[db] disconnected"));
  // Log the error class only: driver messages can contain host names.
  mongoose.connection.on("error", (err: Error) => console.error(`[db] connection error: ${err.name}`));
}

export async function connectDB(): Promise<typeof mongoose> {
  if (mongoose.connection.readyState === 1) return mongoose;

  attachListeners();
  cache.promise ??= mongoose
    .connect(env.MONGODB_URI, {
      dbName: env.DB_NAME,
      serverSelectionTimeoutMS: 10_000,
      maxPoolSize: 10,
    })
    .catch((err: unknown) => {
      cache.promise = null; // allow a retry on the next request
      throw err;
    });

  return cache.promise;
}

export async function disconnectDB(): Promise<void> {
  cache.promise = null;
  await mongoose.disconnect();
}

export const isDBConnected = () => mongoose.connection.readyState === 1;
