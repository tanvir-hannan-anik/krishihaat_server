import { z } from "zod";

export const AI_LIMITS = {
  messageMax: 500,
  historyTurns: 8,
  historyTextMax: 1500,
} as const;

/**
 * POST /ai/assistant. Strict: only the buyer's message and (optionally) the last few turns of the chat
 * the client is showing. History is conversation text only; the server never trusts it for data.
 */
export const assistantBody = z.strictObject({
  message: z
    .string({ error: "Message is required" })
    .trim()
    .min(2, "Ask a question (at least 2 characters)")
    .max(AI_LIMITS.messageMax, `Keep the question under ${AI_LIMITS.messageMax} characters`),
  history: z
    .array(
      z.strictObject({
        role: z.enum(["user", "model"]),
        text: z.string().trim().min(1).max(AI_LIMITS.historyTextMax),
      }),
    )
    .max(AI_LIMITS.historyTurns, `Send at most the last ${AI_LIMITS.historyTurns} turns`)
    .optional(),
});
export type AssistantBody = z.infer<typeof assistantBody>;
