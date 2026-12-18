// Vercel serverless entry. The app connects to MongoDB lazily (cached) per request.
import { app } from "../src/app.js";

export default app;
