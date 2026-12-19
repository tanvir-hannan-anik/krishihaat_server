import { env } from "../../config/env.js";
import { ApiError } from "../../utils/ApiError.js";
import { Photo } from "./photo.model.js";
import { PHOTOS_PER_ACCOUNT, sniffPhotoType } from "./photo.rules.js";

export const PhotoService = {
  async upload(ownerId: string, body: unknown) {
    // express.raw leaves a non-Buffer body when the Content-Type is not one of the accepted ones.
    const type = Buffer.isBuffer(body) ? sniffPhotoType(body) : null;
    if (!Buffer.isBuffer(body) || !type) throw ApiError.badRequest("Upload a JPG, PNG or WebP photo.");
    if ((await Photo.countDocuments({ ownerId })) >= PHOTOS_PER_ACCOUNT) {
      throw new ApiError(429, "RATE_LIMITED", `You have reached the limit of ${PHOTOS_PER_ACCOUNT} uploaded photos. Paste a photo link instead.`);
    }
    const photo = await Photo.create({ data: body, contentType: type, size: body.length, ownerId });
    return { url: `${env.SERVER_URL.replace(/\/+$/, "")}/api/photos/${photo.id}` };
  },

  async read(id: string) {
    const photo = await Photo.findById(id).select("data contentType");
    if (!photo) throw ApiError.notFound("Photo not found");
    return photo;
  },
};
