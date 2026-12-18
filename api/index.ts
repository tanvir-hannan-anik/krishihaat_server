// Vercel serverless entry (vercel.json routes every path here; no static build step). The app connects to MongoDB lazily (cached) per request.
import { app } from "../src/app.js";

export default app;
