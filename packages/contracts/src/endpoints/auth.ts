import { emailSchema, isoDateTimeSchema, passwordSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope } from "../envelope";
import { permissionSchema, userRoleSchema } from "../enums";
import { userStatusSchema } from "../entities/users";

// /api/v1/auth/*. Request bodies for sign-up and sign-in are in requests/auth.ts.

/** One-time tokens from verification and reset emails. */
const oneTimeTokenSchema = z.string().trim().min(16).max(512);

export const verifyEmailRequestSchema = z.object({ token: oneTimeTokenSchema });
export type VerifyEmailRequest = z.infer<typeof verifyEmailRequestSchema>;

/** POST /auth/resend-verification and POST /auth/forgot-password. */
export const emailRequestSchema = z.object({ email: emailSchema });
export type EmailRequest = z.infer<typeof emailRequestSchema>;

export const resetPasswordRequestSchema = z.object({
  token: oneTimeTokenSchema,
  password: passwordSchema,
});
export type ResetPasswordRequest = z.infer<typeof resetPasswordRequestSchema>;

/** The signed-in user as returned by auth endpoints. */
export const authUserSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string(),
  emailVerified: z.boolean(),
  role: userRoleSchema,
  status: userStatusSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

/** GET /auth/session. `permissions` are for shaping the UI; the server re-checks every request. */
export const sessionResponseSchema = z.object({
  user: authUserSchema,
  permissions: z.array(permissionSchema),
  expiresAt: isoDateTimeSchema,
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

/**
 * POST /auth/sign-in. Web clients get an httpOnly session cookie. Mobile clients (header
 * `x-client-platform: mobile`) also get `token`, a signed bearer token for secure storage.
 */
export const signInResponseSchema = sessionResponseSchema.extend({
  token: z.string().min(1).optional(),
});
export type SignInResponse = z.infer<typeof signInResponseSchema>;

/**
 * Neutral acknowledgement for sign-up, resend-verification and forgot-password. The same
 * message is returned whether or not an account exists, so emails can't be enumerated.
 */
export const acknowledgementSchema = z.object({ message: z.string() });
export type Acknowledgement = z.infer<typeof acknowledgementSchema>;

export const sessionEnvelopeSchema = dataEnvelope(sessionResponseSchema);
export const signInEnvelopeSchema = dataEnvelope(signInResponseSchema);
export const acknowledgementEnvelopeSchema = dataEnvelope(acknowledgementSchema);
