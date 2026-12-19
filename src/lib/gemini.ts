import { env } from "../config/env.js";

/**
 * Minimal Google Gemini client (REST generateContent, no SDK). Docs: https://ai.google.dev/api/generate-content
 *
 * Rules (same as lib/sslcommerz.ts):
 *  - The key comes only from env (GEMINI_API_KEY), travels only in the x-goog-api-key header, and is never
 *    logged, returned or put in an error message.
 *  - Every call has a timeout. Problems throw GeminiError with a kind the caller maps to a friendly response.
 *  - `gemini.generate` is looked up on the exported object at call time, so tests can replace it.
 */

const BASE = "https://generativelanguage.googleapis.com/v1beta";
/** One answer may take this long in total, across fallback models (fits a 60 s serverless request). */
const TOTAL_BUDGET_MS = 55_000;
/** A single model attempt gives up after this, leaving time for a fallback. */
const ATTEMPT_TIMEOUT_MS = 30_000;
/**
 * First choice (override with GEMINI_MODEL) and fallbacks tried when a model is overloaded (503), times out or
 * is out of free-tier quota (429). Measured 2026-12-18 from Bangladesh: gemini-2.5-flash ≈ 3–4 s;
 * gemini-flash-latest (→ gemini-3.8-flash) 19–49 s; all of them returned intermittent 503s.
 */
export const DEFAULT_GEMINI_MODEL = "gemini-2.5-flash";
const FALLBACK_MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest"];

export type GeminiErrorKind = "NOT_CONFIGURED" | "RATE_LIMITED" | "UNAVAILABLE" | "BLOCKED" | "BAD_RESPONSE" | "UNSUPPORTED_OPTION";
export class GeminiError extends Error {
  constructor(
    public readonly kind: GeminiErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "GeminiError";
  }
}

export type GeminiTurn = { role: "user" | "model"; text: string };
export type GenerateInput = {
  systemInstruction: string;
  contents: GeminiTurn[];
  maxOutputTokens?: number;
  temperature?: number;
  /** Gemini 3 thinking level. "low" keeps answers fast; dropped automatically if the model rejects it. */
  thinkingLevel?: "low" | "high";
  /** Ask for a JSON answer in this shape (Gemini Schema object). The caller still validates the text. */
  responseSchema?: Record<string, unknown>;
};
export type GenerateResult = { text: string; model: string; finishReason: string };

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
  error?: { code?: number; status?: string; message?: string };
};

export const geminiModel = () => env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
export const isGeminiConfigured = () => Boolean(env.GEMINI_API_KEY?.trim());

export const geminiModels = () => [...new Set([geminiModel(), ...FALLBACK_MODELS])];

/**
 * Tries the models in order. Moves to the next one only when the current one is overloaded, unreachable,
 * timed out or out of quota; any other problem (bad key, blocked prompt, bad answer) is final.
 */
async function generate(input: GenerateInput): Promise<GenerateResult> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  const failures: GeminiError[] = [];
  for (const model of geminiModels()) {
    const left = deadline - Date.now();
    if (left < 3_000) break;
    try {
      return await requestWithOptions(input, model, Math.min(ATTEMPT_TIMEOUT_MS, left));
    } catch (err) {
      if (!(err instanceof GeminiError) || !["UNAVAILABLE", "RATE_LIMITED"].includes(err.kind)) throw err;
      failures.push(err);
    }
  }
  // Every model was busy: report quota only if quota was the problem everywhere.
  if (failures.length && failures.every((f) => f.kind === "RATE_LIMITED")) throw new GeminiError("RATE_LIMITED", "Gemini quota exceeded on every model");
  throw new GeminiError("UNAVAILABLE", `Gemini unavailable (${failures.map((f) => f.message).join("; ") || "no time left"})`);
}

async function requestWithOptions(input: GenerateInput, model: string, timeoutMs: number): Promise<GenerateResult> {
  try {
    return await request(input, model, timeoutMs);
  } catch (err) {
    // Not every model accepts a thinking level: retry the same model once without it.
    if (err instanceof GeminiError && err.kind === "UNSUPPORTED_OPTION" && input.thinkingLevel) {
      return request({ ...input, thinkingLevel: undefined }, model, timeoutMs);
    }
    if (err instanceof GeminiError && err.kind === "UNSUPPORTED_OPTION") throw new GeminiError("BAD_RESPONSE", err.message);
    throw err;
  }
}

async function request(input: GenerateInput, model: string, timeoutMs: number): Promise<GenerateResult> {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) throw new GeminiError("NOT_CONFIGURED", "GEMINI_API_KEY is not configured");

  let res: Response;
  try {
    res = await fetch(`${BASE}/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: input.systemInstruction }] },
        contents: input.contents.map((t) => ({ role: t.role, parts: [{ text: t.text }] })),
        generationConfig: {
          temperature: input.temperature ?? 0.4,
          maxOutputTokens: input.maxOutputTokens ?? 1024,
          ...(input.responseSchema ? { responseMimeType: "application/json", responseSchema: input.responseSchema } : {}),
          ...(input.thinkingLevel ? { thinkingConfig: { thinkingLevel: input.thinkingLevel } } : {}),
        },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const reason = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "could not connect";
    throw new GeminiError("UNAVAILABLE", `${model} ${reason}`);
  }

  let body: GeminiResponse;
  try {
    body = (await res.json()) as GeminiResponse;
  } catch {
    throw new GeminiError(res.ok ? "BAD_RESPONSE" : "UNAVAILABLE", `Gemini answered HTTP ${res.status} without JSON`);
  }

  if (!res.ok) {
    const status = body.error?.status ?? "";
    // Only Google's status word goes into our message: never the raw text (it can echo request details).
    if (res.status === 429 || status === "RESOURCE_EXHAUSTED") throw new GeminiError("RATE_LIMITED", `${model} quota exceeded`);
    if (res.status === 401 || res.status === 403 || /API_KEY|PERMISSION_DENIED|UNAUTHENTICATED/.test(status) || /api key/i.test(body.error?.message ?? "")) {
      throw new GeminiError("NOT_CONFIGURED", `Gemini rejected the API key (${status || res.status})`);
    }
    if (res.status === 404) throw new GeminiError("NOT_CONFIGURED", `Gemini model "${model}" not found`);
    if (res.status === 400 && /think/i.test(body.error?.message ?? "")) throw new GeminiError("UNSUPPORTED_OPTION", "Gemini rejected the thinking setting");
    throw new GeminiError("UNAVAILABLE", `${model} answered HTTP ${res.status} ${status}`.trim());
  }

  if (body.promptFeedback?.blockReason) throw new GeminiError("BLOCKED", `Prompt blocked: ${body.promptFeedback.blockReason}`);
  const candidate = body.candidates?.[0];
  const finishReason = candidate?.finishReason ?? "UNKNOWN";
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!text) {
    if (/SAFETY|BLOCK|PROHIBITED|RECITATION|SPII/.test(finishReason)) throw new GeminiError("BLOCKED", `Answer blocked: ${finishReason}`);
    throw new GeminiError("BAD_RESPONSE", `Gemini returned no text (${finishReason})`);
  }
  return { text, model: body.modelVersion || model, finishReason };
}

export const gemini = { generate, isConfigured: isGeminiConfigured, model: geminiModel, models: geminiModels };
