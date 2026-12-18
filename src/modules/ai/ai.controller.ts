import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse.js";
import { AiService } from "./ai.service.js";
import type { AssistantBody } from "./ai.validation.js";

export const AiController = {
  assistant: (async (req, res) => {
    const result = await AiService.assistant(req.body as AssistantBody);
    sendResponse(res, {
      message: result.batches.length ? `Assistant reply with ${result.batches.length} matching batch(es)` : "Assistant reply",
      data: result,
    });
  }) satisfies RequestHandler,
};
