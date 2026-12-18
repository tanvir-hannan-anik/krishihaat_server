import type { Server } from "node:http";
import { app } from "./app.js";
import { connectDB, disconnectDB } from "./config/db.js";
import { env } from "./config/env.js";

/** Long-running entry (local dev, Render). Vercel uses api/index.ts instead. */
async function main() {
  try {
    await connectDB();
  } catch (err) {
    console.error(`[db] initial connection failed (${(err as Error).name}). Check MONGODB_URI / network access.`);
    process.exit(1);
  }

  const server: Server = app.listen(env.PORT, () => {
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
