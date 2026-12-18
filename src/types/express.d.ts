import type { Role } from "../constants/enums.js";

declare global {
  namespace Express {
    interface Request {
      /** Set by verifyToken from a verified BetterAuth JWT. */
      user?: { id: string; email: string; role: Role };
      /** Set by the role middlewares: the fresh database record of the caller. */
      dbUser?: {
        _id: unknown;
        name: string;
        email: string;
        image?: string | null;
        role: Role;
        isVerified: boolean;
        phone?: string;
        district?: string;
        address?: string;
        farmName?: string;
      };
    }
  }
}

export {};
