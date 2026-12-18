import type { RequestHandler } from "express";
import type { CropCategory } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { CropService } from "./crop.service.js";

export const CropController = {
  list: (async (req, res) => {
    const crops = await CropService.list(req.query as { active?: "true" | "false"; category?: CropCategory });
    sendResponse(res, { message: "Crops retrieved", data: crops });
  }) satisfies RequestHandler,

  getById: (async (req, res) => {
    const crop = await CropService.getById(String(req.params.id));
    sendResponse(res, { message: "Crop retrieved", data: crop });
  }) satisfies RequestHandler,
};
