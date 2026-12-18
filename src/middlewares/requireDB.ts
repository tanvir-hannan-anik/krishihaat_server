import type { RequestHandler } from "express";
import { connectDB } from "../config/db.js";

/**
 * Makes sure the (cached) MongoDB connection is ready before a route touches the database.
 * Needed on serverless, where a cold invocation starts without a connection.
 * A connection failure is turned into 503 by errorHandler.
 */
export const requireDB: RequestHandler = async (_req, _res, next) => {
  await connectDB();
  next();
};
