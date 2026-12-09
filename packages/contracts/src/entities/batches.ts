import { isoDateTimeSchema, slugSchema, timeZoneSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import {
  attendanceStatusSchema,
  classSessionStatusSchema,
  classroomModeSchema,
  enrollmentStatusSchema,
} from "../enums";
import { experienceLevelSchema } from "./users";

export const BATCH_STATUSES = ["draft", "active", "archived"] as const;
export const batchStatusSchema = z.enum(BATCH_STATUSES);
export type BatchStatus = z.infer<typeof batchStatusSchema>;

/** Recurring weekly rule in the batch's time zone. Weekdays: 0 = Sunday … 6 = Saturday. */
export const scheduleRuleSchema = z.object({
  weekdays: z.array(z.number().int().min(0).max(6)).min(1).max(7),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM"),
  durationMinutes: z.number().int().min(15).max(240),
});
export type ScheduleRule = z.infer<typeof scheduleRuleSchema>;

export const batchSchema = z.object({
  id: uuidSchema,
  name: z.string().trim().min(1).max(80),
  programSlug: slugSchema,
  description: z.string().trim().max(1000),
  level: z.union([experienceLevelSchema, z.literal("all")]),
  primaryInstructorId: uuidSchema,
  assistantInstructorIds: z.array(uuidSchema),
  timezone: timeZoneSchema,
  capacity: z.number().int().positive().max(500),
  enrolledCount: z.number().int().min(0),
  defaultMode: classroomModeSchema,
  status: batchStatusSchema,
  schedule: z.array(scheduleRuleSchema).min(1),
  startedOn: z.iso.date(),
});
export type Batch = z.infer<typeof batchSchema>;

export const classSessionSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  title: z.string().trim().min(1).max(120),
  focus: z.string().trim().max(160).nullable(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  mode: classroomModeSchema,
  status: classSessionStatusSchema,
});
export type ClassSession = z.infer<typeof classSessionSchema>;

export const enrollmentSchema = z.object({
  batchId: uuidSchema,
  studentId: uuidSchema,
  status: enrollmentStatusSchema,
  enrolledAt: isoDateTimeSchema,
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

export const attendanceRecordSchema = z.object({
  classSessionId: uuidSchema,
  studentId: uuidSchema,
  status: attendanceStatusSchema,
  connectedMinutes: z.number().int().min(0),
});
export type AttendanceRecord = z.infer<typeof attendanceRecordSchema>;
