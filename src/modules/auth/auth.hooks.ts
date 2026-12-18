import type { BetterAuthOptions } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import type { ZodError } from "zod";
import { signUpBodySchema, updateUserBodySchema } from "./auth.validation.js";

/*
 * IMPORTANT (verified against better-auth 1.7.30 source, api/dispatch.mjs + db/with-hooks.mjs):
 *  - A request hook's returned `context` is merged with defu → keys can be OVERWRITTEN with
 *    non-null values but never REMOVED (null/undefined are ignored).
 *  - A database hook's returned `data` is merged with `{ ...original, ...data }` → keys can be
 *    overwritten (including with null) but deleting them has no effect.
 * Therefore protected fields are either overwritten with a safe value (sign-up) or the request
 * is rejected (profile updates). Nothing relies on deleting keys.
 */

/** Turns the first zod issue into a BetterAuth 400 with a field hint the client can show. */
function badRequest(error: ZodError): never {
  const issue = error.issues[0]!;
  throw new APIError("BAD_REQUEST", {
    message: issue.message,
    code: "VALIDATION_ERROR",
    field: issue.path.join(".") || undefined,
  });
}

/** The only roles a person may pick for themselves. Anything else (incl. "admin") → "user". */
export const sanitizeSignUpRole = (role: unknown): "user" | "operator" => (role === "operator" ? "operator" : "user");

/** Fields nobody may change on themselves through /update-user. */
const PROTECTED_PROFILE_FIELDS = ["role", "isVerified", "email", "emailVerified"] as const;

/**
 * Request-level guard (runs before BetterAuth's endpoint logic), enforced on the SERVER:
 *  - /sign-up/email: password policy, phone, district, farmName for operators; role overwritten.
 *  - /update-user:   field validation; attempts to change protected fields are rejected.
 */
export const authBeforeHook = createAuthMiddleware(async (ctx) => {
  if (ctx.path === "/sign-up/email") {
    const parsed = signUpBodySchema.safeParse(ctx.body ?? {});
    if (!parsed.success) badRequest(parsed.error);
    const role = sanitizeSignUpRole(parsed.data.role);
    return { context: { body: { ...parsed.data, role } } };
  }

  if (ctx.path === "/update-user") {
    const body = (ctx.body ?? {}) as Record<string, unknown>;
    const forbidden = PROTECTED_PROFILE_FIELDS.filter((key) => key in body);
    if (forbidden.length) {
      throw new APIError("FORBIDDEN", {
        message: `You cannot change ${forbidden.join(", ")} yourself`,
        code: "FORBIDDEN_FIELD",
      });
    }
    // The session is not loaded yet at hook time, so read it explicitly.
    const session = "farmName" in body ? await getSessionFromCtx(ctx) : null;
    const sessionRole = (session?.user as { role?: unknown } | undefined)?.role;
    if ("farmName" in body && sessionRole !== "operator") {
      throw new APIError("FORBIDDEN", { message: "Only operators have a farm name", code: "FORBIDDEN_FIELD" });
    }
    const parsed = updateUserBodySchema.safeParse(body);
    if (!parsed.success) badRequest(parsed.error);
    return { context: { body: parsed.data } };
  }
});

type UserDatabaseHooks = NonNullable<NonNullable<BetterAuthOptions["databaseHooks"]>["user"]>;

/**
 * Database hooks: the final authority on what is written to the `user` collection,
 * whichever endpoint (email sign-up, Google callback, update-user) triggered the write.
 */
export const userDatabaseHooks: UserDatabaseHooks = {
  create: {
    async before(user, ctx) {
      // Only the email sign-up form may request "operator". Everything else (Google OAuth,
      // forged values such as "admin", missing role) becomes a plain buyer.
      const isEmailSignUp = ctx?.path === "/sign-up/email";
      const role = isEmailSignUp ? sanitizeSignUpRole(user.role) : "user";
      return {
        data: {
          ...user,
          role,
          isVerified: false,
          farmName: role === "operator" ? ((user.farmName as string | undefined) ?? null) : null,
        },
      };
    },
  },
  update: {
    async before(data, ctx) {
      // Backstop: the request hook already rejects these on /update-user. BetterAuth's own
      // internal flows (e.g. OAuth setting emailVerified) are not affected.
      if (ctx?.path !== "/update-user") return;
      const forbidden = PROTECTED_PROFILE_FIELDS.filter((key) => key in data);
      if (forbidden.length) {
        throw new APIError("FORBIDDEN", { message: `You cannot change ${forbidden.join(", ")} yourself` });
      }
    },
  },
};
