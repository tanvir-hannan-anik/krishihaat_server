import type { Role } from "../../constants/enums.js";
import { ApiError } from "../../utils/ApiError.js";
import { User } from "../user/user.model.js";

const LIST_FIELDS = "name email image role isVerified phone district farmName createdAt";

export const AdminService = {
  async listUsers(role?: Role) {
    return User.find(role ? { role } : {}).select(LIST_FIELDS).sort({ createdAt: -1 }).lean();
  },

  /**
   * The ONE app-owned write to the user collection: an admin verifies or unverifies an operator.
   * Only operator accounts can be targeted; the role itself is never changed here.
   */
  async setOperatorVerification(id: string, isVerified: boolean) {
    const updated = await User.findOneAndUpdate(
      { _id: id, role: "operator" },
      { $set: { isVerified } },
      { returnDocument: "after", runValidators: true },
    )
      .select(LIST_FIELDS)
      .lean();
    if (updated) return updated;
    if (await User.exists({ _id: id })) throw ApiError.badRequest("Only operator accounts can be verified");
    throw ApiError.notFound("User not found");
  },
};
