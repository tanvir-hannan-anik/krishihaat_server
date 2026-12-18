import mongoose, { type ClientSession } from "mongoose";

/**
 * Runs `work` in a MongoDB transaction (replica set / Atlas). withTransaction retries transient errors,
 * e.g. a write conflict with a concurrent payment settlement or status change, so `work` must be safe to
 * re-run: every write in it should be conditional.
 */
export async function inTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  const session = await mongoose.startSession();
  try {
    let result!: T;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}
