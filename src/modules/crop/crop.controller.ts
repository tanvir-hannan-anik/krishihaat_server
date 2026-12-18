import type { RequestHandler } from "express";
import type { CropCategory } from "../../constants/enums.js";
import { sendResponse } from "../../utils/sendResponse.js";
import { CropService } from "./crop.service.js";

export const CropController = {
  listActive: (async (req, res) => {
    const crops = await CropService.listActive((req.query as { category?: CropCategory }).category);
    sendResponse(res, { message: "Crops retrieved", data: crops });
  }) satisfies RequestHandler,

  getActive: (async (req, res) => {
    const crop = await CropService.getActive(String(req.params.id));
    sendResponse(res, { message: "Crop retrieved", data: crop });
  }) satisfies RequestHandler,

  listAll: (async (req, res) => {
    const crops = await CropService.listAll(req.query as { status?: "active" | "inactive"; category?: CropCategory });
    sendResponse(res, { message: "Crops retrieved", data: crops });
  }) satisfies RequestHandler,

  create: (async (req, res) => {
    const crop = await CropService.create(req.body);
    sendResponse(res, { statusCode: 201, message: "Crop created", data: crop });
  }) satisfies RequestHandler,

  update: (async (req, res) => {
    const crop = await CropService.update(String(req.params.id), req.body);
    const message =
      Object.keys(req.body).length === 1 && "isActive" in req.body
        ? crop.isActive ? "Crop activated" : "Crop deactivated"
        : "Crop updated";
    sendResponse(res, { message, data: crop });
  }) satisfies RequestHandler,

  remove: (async (req, res) => {
    await CropService.remove(String(req.params.id));
    sendResponse(res, { message: "Crop deleted" });
  }) satisfies RequestHandler,
};
