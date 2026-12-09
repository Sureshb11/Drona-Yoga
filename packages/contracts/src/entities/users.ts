import {
  assetRefSchema,
  emailSchema,
  isoDateTimeSchema,
  personNameSchema,
  phoneE164Schema,
  slugSchema,
  uuidSchema,
} from "@repo/validation";
import { z } from "zod";
import { userRoleSchema } from "../enums";

export const USER_STATUSES = ["active", "invited", "suspended"] as const;
export const userStatusSchema = z.enum(USER_STATUSES);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const EXPERIENCE_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export const experienceLevelSchema = z.enum(EXPERIENCE_LEVELS);
export type ExperienceLevel = z.infer<typeof experienceLevelSchema>;

/** Minimal user shape used in lists, chat, rosters and admin tables. */
export const userSummarySchema = z.object({
  id: uuidSchema,
  name: personNameSchema,
  email: emailSchema,
  role: userRoleSchema,
  status: userStatusSchema,
  avatarUrl: assetRefSchema.nullable(),
  joinedAt: isoDateTimeSchema,
  lastActiveAt: isoDateTimeSchema.nullable(),
});
export type UserSummary = z.infer<typeof userSummarySchema>;

export const studentProfileSchema = userSummarySchema.extend({
  phone: phoneE164Schema.nullable(),
  city: z.string().trim().max(80).nullable(),
  experienceLevel: experienceLevelSchema,
  goals: z.array(z.string().trim().min(1).max(60)).max(8),
});
export type StudentProfile = z.infer<typeof studentProfileSchema>;

/** Public instructor profile (marketing site and batch pages). */
export const instructorProfileSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
  slug: slugSchema,
  name: personNameSchema,
  title: z.string().trim().min(1).max(80),
  bio: z.string().trim().min(1).max(2000),
  specialties: z.array(z.string().trim().min(1).max(40)).max(10),
  certifications: z.array(z.string().trim().min(1).max(120)).max(10),
  yearsExperience: z.number().int().min(0).max(80),
  languages: z.array(z.string().trim().min(1).max(30)).max(8),
  featured: z.boolean(),
  avatarUrl: assetRefSchema.nullable(),
});
export type InstructorProfile = z.infer<typeof instructorProfileSchema>;
