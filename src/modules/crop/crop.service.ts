import type { CropCategory } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { Crop } from "./crop.model.js";

export const CropService = {
  async list({ active, category }: { active?: "true" | "false"; category?: CropCategory }) {
    return Crop.find({
      ...(active ? { isActive: active === "true" } : {}),
      ...(category ? { category } : {}),
    })
      .sort({ name: 1 })
      .lean();
  },

  async getById(id: string) {
    const crop = await Crop.findById(id).lean();
    if (!crop) throw ApiError.notFound("Crop not found");
    return crop;
  },
};
