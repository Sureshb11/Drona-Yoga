import { emailSchema, passwordSchema, personNameSchema } from "@repo/validation";
import { z } from "zod";

export const signInRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password"),
});
export type SignInRequest = z.infer<typeof signInRequestSchema>;

export const signUpRequestSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  password: passwordSchema,
  acceptTerms: z.literal(true, { error: "Please accept the terms to continue" }),
});
export type SignUpRequest = z.infer<typeof signUpRequestSchema>;
