import type { RequestHandler } from "express";
import { sendResponse } from "../../utils/sendResponse.js";
import { UserService } from "./user.service.js";

export const UserController = {
  getMe: (async (req, res) => {
    const me = await UserService.getMe(req.user!.email);
    sendResponse(res, { message: "Profile retrieved", data: me });
  }) satisfies RequestHandler,
};
