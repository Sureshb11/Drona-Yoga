import { personNameSchema, phoneE164Schema } from "@repo/validation";
import { z } from "zod";
import { experienceLevelSchema } from "../entities/users";

export const updateProfileRequestSchema = z.object({
  name: personNameSchema,
  phone: phoneE164Schema.nullable(),
  city: z.string().trim().max(80).nullable(),
  experienceLevel: experienceLevelSchema,
  goals: z.array(z.string().trim().min(1).max(60)).max(8),
});
export type UpdateProfileRequest = z.infer<typeof updateProfileRequestSchema>;
