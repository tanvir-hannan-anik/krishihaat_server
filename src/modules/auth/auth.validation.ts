import { z } from "zod";
import { DISTRICTS } from "../../constants/districts.js";
import { BD_PHONE_REGEX } from "../../utils/validators.js";

/** Password policy from the assignment: ≥ 6 chars, one uppercase, one lowercase. */
export const PASSWORD_MIN_LENGTH = 6;
export const PASSWORD_MAX_LENGTH = 128;

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, "Password is too long")
  .regex(/[A-Z]/, "Password needs at least one uppercase letter")
  .regex(/[a-z]/, "Password needs at least one lowercase letter");

export const nameSchema = z.string().trim().min(2, "Please enter your full name").max(80, "Name is too long");
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, ""))
  .pipe(z.string().regex(BD_PHONE_REGEX, "Enter a valid Bangladeshi mobile number (01XXXXXXXXX)"));
export const districtSchema = z.enum(DISTRICTS as [string, ...string[]], { error: "Choose one of the 64 districts" });
export const farmNameSchema = z.string().trim().min(2, "Farm / group name is required").max(120, "Farm name is too long");
export const addressSchema = z.string().trim().max(300, "Address is too long");
export const imageSchema = z.url("Photo must be a valid URL").max(2048).nullable();

/**
 * Body of POST /api/auth/sign-up/email (BetterAuth endpoint, checked in a before-hook).
 * `role` is NOT validated here: per the assignment, any value other than "operator" is saved as "user"
 * (that coercion happens in the user.create.before database hook, which is the final authority).
 */
export const signUpBodySchema = z
  .object({
    name: nameSchema,
    email: z.email("Enter a valid email address"),
    password: passwordSchema,
    phone: phoneSchema,
    district: districtSchema,
    role: z.unknown().optional(),
    farmName: z.string().optional(),
    image: imageSchema.optional(),
  })
  .loose()
  .superRefine((body, ctx) => {
    if (body.role === "operator") {
      const farm = farmNameSchema.safeParse(body.farmName ?? "");
      if (!farm.success) ctx.addIssue({ code: "custom", path: ["farmName"], message: farm.error.issues[0]!.message });
    }
  });

/** Body of POST /api/auth/update-user. Every field is optional; role/isVerified/email are stripped elsewhere. */
export const updateUserBodySchema = z
  .object({
    name: nameSchema.optional(),
    image: imageSchema.optional(),
    phone: phoneSchema.optional(),
    district: districtSchema.optional(),
    address: addressSchema.optional(),
    farmName: farmNameSchema.optional(),
  })
  .loose();
