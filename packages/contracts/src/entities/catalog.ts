import { slugSchema } from "@repo/validation";
import { z } from "zod";
import { classroomModeSchema } from "../enums";
import { experienceLevelSchema } from "./users";

/** A yoga program as presented on the public site. Batches run a program on a schedule. */
export const programSchema = z.object({
  slug: slugSchema,
  name: z.string().trim().min(1).max(80),
  tagline: z.string().trim().min(1).max(140),
  description: z.string().trim().min(1).max(2000),
  level: z.union([experienceLevelSchema, z.literal("all")]),
  focus: z.array(z.string().trim().min(1).max(40)).max(8),
  benefits: z.array(z.string().trim().min(1).max(120)).max(8),
  sessionMinutes: z.number().int().positive().max(240),
  sessionsPerWeek: z.number().int().positive().max(14),
  mode: classroomModeSchema,
});
export type Program = z.infer<typeof programSchema>;
