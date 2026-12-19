import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse.js";
import { PhotoService } from "./photo.service.js";

export const PhotoController = {
  upload: (async (req, res) => {
    const photo = await PhotoService.upload(req.user!.id, req.body);
    sendResponse(res, { statusCode: 201, message: "Photo uploaded", data: photo });
  }) satisfies RequestHandler,

  read: (async (req, res) => {
    const photo = await PhotoService.read(String(req.params.id));
    res
      .set({
        "Content-Type": photo.contentType,
        "Cache-Control": "public, max-age=31536000, immutable",
        // helmet's default (same-origin) would stop the client's site from showing the photo.
        "Cross-Origin-Resource-Policy": "cross-origin",
      })
      .send(photo.data);
  }) satisfies RequestHandler,
};
