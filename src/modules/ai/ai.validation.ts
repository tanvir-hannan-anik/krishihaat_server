import { z } from "zod";
import { DISTRICTS } from "../../constants/districts.js";
import { CROP_CATEGORIES } from "../../constants/enums.js";
import { objectId } from "../../middlewares/objectIdParam.js";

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

const language = z.enum(["en", "bn"]).default("en");
export type WriterLanguage = z.infer<typeof language>;

/** POST /ai/batch-description. The crop's name and category are read from the database by id. */
export const batchDescriptionBody = z.strictObject({
  cropId: objectId("crop id"),
  district: z.enum(DISTRICTS as [string, ...string[]]).optional(),
  harvestDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD").optional(),
  title: z.string().trim().max(120).optional(),
  description: z.string().trim().max(2000).optional(),
  notes: z.string().trim().max(500, "Keep your notes under 500 characters").optional(),
  language,
});
export type BatchDescriptionBody = z.infer<typeof batchDescriptionBody>;

/** POST /ai/crop-description (admin). */
export const cropDescriptionBody = z.strictObject({
  name: z.string().trim().min(2, "Enter the crop name first").max(80),
  category: z.enum(CROP_CATEGORIES),
  season: z.string().trim().max(60).optional(),
  description: z.string().trim().max(500).optional(),
  language,
});
export type CropDescriptionBody = z.infer<typeof cropDescriptionBody>;

/** POST /ai/operator-advice: the batches are always the caller's own, read by the server. */
export const operatorAdviceBody = z.strictObject({ language });
export type OperatorAdviceBody = z.infer<typeof operatorAdviceBody>;
