import { emailSchema, personNameSchema, phoneE164Schema } from "@repo/validation";
import { z } from "zod";

export const CONTACT_TOPICS = ["membership", "programs", "corporate", "support", "other"] as const;

export const contactRequestSchema = z.object({
  name: personNameSchema,
  email: emailSchema,
  phone: phoneE164Schema.optional(),
  topic: z.enum(CONTACT_TOPICS),
  message: z.string().trim().min(20, "Tell us a little more (at least 20 characters)").max(2000),
});
export type ContactRequest = z.infer<typeof contactRequestSchema>;
