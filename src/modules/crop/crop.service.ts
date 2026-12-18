import type { CropCategory } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { Batch } from "../batch/batch.model.js";
import { Crop } from "./crop.model.js";
import type { CreateCropInput, UpdateCropInput } from "./crop.validation.js";

/** Case-insensitive name match, the same collation as the unique index. */
const NAME_COLLATION = { locale: "en", strength: 2 } as const;

async function assertNameFree(name: string, exceptId?: string) {
  const clash = await Crop.findOne({ name, ...(exceptId ? { _id: { $ne: exceptId } } : {}) })
    .collation(NAME_COLLATION)
    .select("_id")
    .lean();
  if (clash) throw ApiError.conflict("DUPLICATE", `A crop named "${name}" already exists`);
}

export const CropService = {
  /** Public: active crops only (the operator dropdown and the public catalogue). */
  async listActive(category?: CropCategory) {
    return Crop.find({ isActive: true, ...(category ? { category } : {}) }).sort({ name: 1 }).lean();
  },

  /** Public: an inactive crop is hidden, exactly like a missing one. */
  async getActive(id: string) {
    const crop = await Crop.findOne({ _id: id, isActive: true }).lean();
    if (!crop) throw ApiError.notFound("Crop not found");
    return crop;
  },

  /** Admin: every crop + how many batches use it (so the UI knows delete vs deactivate). */
  async listAll({ status, category }: { status?: "active" | "inactive"; category?: CropCategory }) {
    const crops = await Crop.find({
      ...(status ? { isActive: status === "active" } : {}),
      ...(category ? { category } : {}),
    })
      .sort({ name: 1 })
      .lean();
    const usage = await Batch.aggregate<{ _id: unknown; count: number }>([
      { $match: { cropId: { $in: crops.map((c) => c._id) } } },
      { $group: { _id: "$cropId", count: { $sum: 1 } } },
    ]);
    const counts = new Map(usage.map((u) => [String(u._id), u.count]));
    return crops.map((c) => ({ ...c, batchCount: counts.get(String(c._id)) ?? 0 }));
  },

  async create(input: CreateCropInput) {
    // Friendly 409 before the insert; the unique index (+ errorHandler) still guards races.
    await assertNameFree(input.name);
    const crop = await Crop.create(input);
    return crop.toObject();
  },

  async update(id: string, input: UpdateCropInput) {
    if (input.name) await assertNameFree(input.name, id);
    const crop = await Crop.findByIdAndUpdate(id, { $set: input }, { returnDocument: "after", runValidators: true }).lean();
    if (!crop) throw ApiError.notFound("Crop not found");
    return crop;
  },

  /**
   * Hard delete. The model's delete hook refuses (409 CROP_IN_USE) when any batch references the
   * crop; the admin deactivates it instead (`PATCH { isActive: false }`).
   */
  async remove(id: string) {
    const crop = await Crop.findOneAndDelete({ _id: id }).lean();
    if (!crop) throw ApiError.notFound("Crop not found");
    return crop;
  },
};
