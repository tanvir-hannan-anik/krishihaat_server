/**
 * npm run db:check
 * Connects with the configured MONGODB_URI and:
 *  1. builds any missing indexes for the 5 application models. It uses createIndexes(),
 *     which never drops indexes, so the email index BetterAuth owns on `user` is safe.
 *     (syncIndexes() would drop indexes not declared in our schemas; never use it here.)
 *  2. prints each collection's document count and index names.
 *  3. reports STALE indexes: ones in the database that the schemas no longer declare (e.g. after a
 *     schema index is replaced). They are only dropped with `npm run db:check -- --drop-stale`, and
 *     never on `user`, whose indexes BetterAuth owns.
 * Safe to run against production after deploying schema changes.
 */
import mongoose from "mongoose";
import { connectDB, disconnectDB } from "../config/db.js";
import { DISTRICTS } from "../constants/districts.js";
import { APP_MODELS } from "../modules/registry.js";

const DROP_STALE = process.argv.includes("--drop-stale");

async function main() {
  if (DISTRICTS.length !== 64 || new Set(DISTRICTS).size !== 64) {
    throw new Error(`District list must contain 64 unique names, found ${DISTRICTS.length}`);
  }

  await connectDB();
  const db = mongoose.connection.db!;
  console.info(`[db:check] connected to database "${db.databaseName}"`);

  for (const [name, model] of Object.entries(APP_MODELS)) {
    await model.createCollection().catch(() => undefined); // exists already → fine
    await model.createIndexes();
    const indexes = await model.collection.indexes();
    const count = await model.estimatedDocumentCount();
    console.info(
      `  ✓ ${name.padEnd(8)} → "${model.collection.collectionName}" (${count} docs) indexes: ${indexes
        .map((i) => i.name)
        .join(", ")}`,
    );

    if (model === APP_MODELS.User) continue; // BetterAuth manages indexes on "user" too
    const { toDrop } = await model.diffIndexes();
    for (const indexName of toDrop) {
      if (DROP_STALE) {
        await model.collection.dropIndex(indexName);
        console.info(`    ✗ dropped stale index ${indexName}`);
      } else {
        console.warn(`    ! stale index ${indexName} (no longer in the schema; run "npm run db:check -- --drop-stale" to drop it)`);
      }
    }
  }

  const appCollections = new Set(Object.values(APP_MODELS).map((m) => m.collection.collectionName));
  const others = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((c) => c.name)
    .filter((n) => !appCollections.has(n));
  console.info(`[db:check] other collections (BetterAuth-managed or unknown): ${others.join(", ") || "none"}`);
}

main()
  .then(async () => {
    await disconnectDB();
    console.info("[db:check] OK");
  })
  .catch(async (err: Error) => {
    console.error(`[db:check] FAILED: ${err.name}: ${err.message.split("\n")[0]}`);
    await disconnectDB().catch(() => undefined);
    process.exit(1);
  });
