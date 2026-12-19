import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse.js";
import { AiService } from "./ai.service.js";
import type { AssistantBody, BatchDescriptionBody, CropDescriptionBody, OperatorAdviceBody } from "./ai.validation.js";
import { AiWriter } from "./ai.writer.js";

export const AiController = {
  assistant: (async (req, res) => {
    const result = await AiService.assistant(req.body as AssistantBody);
    sendResponse(res, {
      message: result.batches.length ? `Assistant reply with ${result.batches.length} matching batch(es)` : "Assistant reply",
      data: result,
    });
  }) satisfies RequestHandler,

  batchDescription: (async (req, res) => {
    const copy = await AiWriter.batchDescription(req.body as BatchDescriptionBody, req.dbUser!);
    sendResponse(res, { message: "Draft written", data: copy });
  }) satisfies RequestHandler,

  cropDescription: (async (req, res) => {
    const copy = await AiWriter.cropDescription(req.body as CropDescriptionBody);
    sendResponse(res, { message: "Draft written", data: copy });
  }) satisfies RequestHandler,

  operatorAdvice: (async (req, res) => {
    const result = await AiWriter.operatorAdvice(req.body as OperatorAdviceBody, req.dbUser!.email);
    sendResponse(res, { message: `${result.tips.length} suggestion(s)`, data: result });
  }) satisfies RequestHandler,
};
