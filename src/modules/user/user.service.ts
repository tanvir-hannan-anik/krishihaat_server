import { ApiError } from "../../utils/ApiError.js";
import { User } from "./user.model.js";

const PUBLIC_FIELDS = "name email image role isVerified phone district address farmName createdAt";

export const UserService = {
  /** The caller's own profile, read fresh from the database (role and isVerified included). */
  async getMe(email: string) {
    const user = await User.findOne({ email }).select(PUBLIC_FIELDS).lean();
    if (!user) throw ApiError.notFound("Account not found");
    return { id: String(user._id), ...user, _id: undefined };
  },
};
