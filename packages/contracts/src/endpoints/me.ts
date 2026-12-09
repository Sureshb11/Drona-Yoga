import { personNameSchema, phoneE164Schema, slugSchema, timeZoneSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope } from "../envelope";
import { permissionSchema } from "../enums";
import { experienceLevelSchema } from "../entities/users";
import { authUserSchema } from "./auth";

/** GET /api/v1/me: the caller's account, profile and role record. */
export const meResponseSchema = z.object({
  user: authUserSchema,
  permissions: z.array(permissionSchema),
  profile: z.object({
    phone: z.string().nullable(),
    city: z.string().nullable(),
    timeZone: z.string(),
    bio: z.string().nullable(),
  }),
  student: z
    .object({ experienceLevel: experienceLevelSchema, goals: z.array(z.string()) })
    .nullable(),
  instructor: z
    .object({
      slug: slugSchema,
      title: z.string(),
      specialties: z.array(z.string()),
      isPublic: z.boolean(),
    })
    .nullable(),
});
export type MeResponse = z.infer<typeof meResponseSchema>;

/**
 * PATCH /api/v1/me. Every field is optional; only provided fields change. Student-only fields
 * are rejected for other roles. Email and role changes are not possible here.
 */
export const updateMeRequestSchema = z
  .object({
    name: personNameSchema,
    phone: phoneE164Schema.nullable(),
    city: z.string().trim().max(80).nullable(),
    timeZone: timeZoneSchema,
    bio: z.string().trim().max(2000).nullable(),
    experienceLevel: experienceLevelSchema,
    goals: z.array(z.string().trim().min(1).max(60)).max(8),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "Provide at least one field" });
export type UpdateMeRequest = z.infer<typeof updateMeRequestSchema>;

export const meEnvelopeSchema = dataEnvelope(meResponseSchema);
