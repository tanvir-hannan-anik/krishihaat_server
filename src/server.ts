import type { Server } from "node:http";
import { app } from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { env, isProduction } from "./config/env.js";
import { APP_MODELS } from "./modules/registry.js";

/** Long-running entry (local dev, Render). Vercel uses api/index.ts instead. */
async function main() {
  try {
    await connectDB();
  } catch (err) {
    console.error(`[db] initial connection failed (${(err as Error).name}). Check MONGODB_URI / network access.`);
    process.exit(1);
  }

  // Development builds indexes automatically (autoIndex). Finish that BEFORE accepting requests: on a brand-new
  // database, index builds racing BetterAuth's first insert into "user" caused a WriteConflict on the first sign-up.
  // Production has autoIndex off and uses `npm run db:check`.
  if (!isProduction) {
    await Promise.all(Object.values(APP_MODELS).map((model) => model.init())).catch((err: unknown) => {
      console.warn(`[db] index build failed (${(err as Error).name}); run npm run db:check`);
    });
  }

  // Express 5 passes listen errors (e.g. EADDRINUSE) to this callback instead of throwing them.
  const server: Server = app.listen(env.PORT, (error?: Error) => {
    if (error) {
      const code = (error as NodeJS.ErrnoException).code;
      console.error(
        code === "EADDRINUSE"
          ? `[server] Port ${env.PORT} is already in use. Stop the other process using it (or set PORT in .env) and start again.`
          : `[server] could not start: ${error.message}`,
      );
      void disconnectDB().finally(() => process.exit(1));
      return;
    }
    console.info(`[server] KrishiHaat API listening on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  });

  const shutdown = (signal: string) => {
    console.info(`[server] ${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
}

process.on("unhandledRejection", (reason) => {
  console.error("[server] unhandled rejection:", reason);
});

void main();
