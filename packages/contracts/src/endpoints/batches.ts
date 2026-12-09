import { isoDateTimeSchema, slugSchema, timeZoneSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope, listEnvelope } from "../envelope";
import {
  attendanceStatusSchema,
  batchMemberRoleSchema,
  classSessionStatusSchema,
  classroomModeSchema,
  enrollmentStatusSchema,
  postingModeSchema,
} from "../enums";
import { batchStatusSchema } from "../entities/batches";
import { experienceLevelSchema } from "../entities/users";

// /api/v1/batches/*: batch management, members, schedules, sessions, attendance and history.

const isoDateSchema = z.iso.date();
const timeOfDaySchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use 24-hour HH:MM");

/** How the caller relates to a batch. Admins see every batch. */
export const BATCH_VIEWER_ROLES = ["admin", "instructor", "student"] as const;
export const batchViewerRoleSchema = z.enum(BATCH_VIEWER_ROLES);
export type BatchViewerRole = z.infer<typeof batchViewerRoleSchema>;

export const batchPersonSchema = z.object({ id: uuidSchema, name: z.string() });
export type BatchPerson = z.infer<typeof batchPersonSchema>;

/** A recurring weekly rule. Weekdays: 0 = Sunday … 6 = Saturday, in the batch's time zone. */
export const batchScheduleSchema = z.object({
  id: uuidSchema,
  weekdays: z.array(z.number().int().min(0).max(6)),
  startTime: timeOfDaySchema,
  durationMinutes: z.number().int(),
  mode: classroomModeSchema,
  validFrom: isoDateSchema,
  validUntil: isoDateSchema.nullable(),
});
export type BatchSchedule = z.infer<typeof batchScheduleSchema>;

export const batchSessionSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  title: z.string(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  mode: classroomModeSchema,
  status: classSessionStatusSchema,
  instructor: batchPersonSchema.nullable(),
  cancelledReason: z.string().nullable(),
});
export type BatchSession = z.infer<typeof batchSessionSchema>;

export const batchSummarySchema = z.object({
  id: uuidSchema,
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  level: experienceLevelSchema.nullable(),
  timeZone: z.string(),
  capacity: z.number().int(),
  activeStudents: z.number().int(),
  defaultMode: classroomModeSchema,
  status: batchStatusSchema,
  postingMode: postingModeSchema,
  startsOn: isoDateSchema.nullable(),
  primaryInstructor: batchPersonSchema.nullable(),
  assistantInstructors: z.array(batchPersonSchema),
  schedules: z.array(batchScheduleSchema),
  nextSession: batchSessionSchema.nullable(),
  viewerRole: batchViewerRoleSchema,
  createdAt: isoDateTimeSchema,
});
export type BatchSummary = z.infer<typeof batchSummarySchema>;

export const listBatchesQuerySchema = z.object({
  status: batchStatusSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
export type ListBatchesQuery = z.infer<typeof listBatchesQuerySchema>;

const batchFields = {
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000),
  level: experienceLevelSchema.nullable(),
  timeZone: timeZoneSchema,
  capacity: z.number().int().min(1).max(500),
  defaultMode: classroomModeSchema,
  startsOn: isoDateSchema.nullable(),
  postingMode: postingModeSchema,
};

/** POST /batches (admin). New batches start as drafts unless created active. */
export const createBatchRequestSchema = z
  .object({
    ...batchFields,
    slug: slugSchema.optional(),
    description: batchFields.description.default(""),
    level: batchFields.level.default(null),
    timeZone: batchFields.timeZone.default("Asia/Kolkata"),
    defaultMode: batchFields.defaultMode.default("regular"),
    startsOn: batchFields.startsOn.default(null),
    postingMode: batchFields.postingMode.default("everyone"),
    status: z.enum(["draft", "active"]).default("draft"),
  })
  .strict();
export type CreateBatchRequest = z.input<typeof createBatchRequestSchema>;

/**
 * PATCH /batches/{id}. Admins may change every field. Assigned instructors may change only the
 * description and the posting mode. Capacity can't drop below the number of active students.
 */
export const updateBatchRequestSchema = z
  .object({ ...batchFields, status: batchStatusSchema })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: "Provide at least one field" });
export type UpdateBatchRequest = z.infer<typeof updateBatchRequestSchema>;

/** PUT /batches/{id}/instructors (admin): the full instructor line-up. */
export const setBatchInstructorsRequestSchema = z
  .object({
    primaryInstructorId: uuidSchema,
    assistantInstructorIds: z.array(uuidSchema).max(5).default([]),
  })
  .strict()
  .refine(
    (v) =>
      !v.assistantInstructorIds.includes(v.primaryInstructorId) &&
      new Set(v.assistantInstructorIds).size === v.assistantInstructorIds.length,
    { message: "Each instructor can appear only once", path: ["assistantInstructorIds"] },
  );
export type SetBatchInstructorsRequest = z.input<typeof setBatchInstructorsRequestSchema>;

/** POST /batches/{id}/students (admin or assigned instructor). */
export const enrollStudentRequestSchema = z.object({ studentId: uuidSchema }).strict();
export type EnrollStudentRequest = z.infer<typeof enrollStudentRequestSchema>;

export const listBatchMembersQuerySchema = z.object({
  /** "active" (default): current members. "all": every membership, including past ones. */
  status: z.enum(["active", "all"]).default("active"),
});
export type ListBatchMembersQuery = z.infer<typeof listBatchMembersQuerySchema>;

/**
 * A batch member. `email` and `subscriptionActive` are shown to instructors and admins only;
 * students see names and roles.
 */
export const batchMemberSchema = z.object({
  membershipId: uuidSchema,
  userId: uuidSchema,
  name: z.string(),
  email: z.string().nullable(),
  memberRole: batchMemberRoleSchema,
  status: enrollmentStatusSchema,
  joinedAt: isoDateTimeSchema.nullable(),
  leftAt: isoDateTimeSchema.nullable(),
  mutedUntil: isoDateTimeSchema.nullable(),
  subscriptionActive: z.boolean().nullable(),
});
export type BatchMember = z.infer<typeof batchMemberSchema>;

/** POST /batches/{id}/schedules. Creating a rule generates its sessions for the next 4 weeks. */
export const createScheduleRequestSchema = z
  .object({
    weekdays: z
      .array(z.number().int().min(0).max(6))
      .min(1)
      .max(7)
      .refine((d) => new Set(d).size === d.length, { message: "Each weekday only once" }),
    startTime: timeOfDaySchema,
    durationMinutes: z.number().int().min(15).max(240),
    mode: classroomModeSchema.optional(),
    validFrom: isoDateSchema,
    validUntil: isoDateSchema.nullable().default(null),
  })
  .strict()
  .refine((v) => v.validUntil === null || v.validUntil >= v.validFrom, {
    message: "The end date must be on or after the start date",
    path: ["validUntil"],
  });
export type CreateScheduleRequest = z.input<typeof createScheduleRequestSchema>;

/** PATCH /batches/{id}/schedules/{scheduleId}: end a rule. Later generated sessions are cancelled. */
export const endScheduleRequestSchema = z.object({ validUntil: isoDateSchema }).strict();
export type EndScheduleRequest = z.infer<typeof endScheduleRequestSchema>;

export const listSessionsQuerySchema = z
  .object({ from: isoDateTimeSchema.optional(), to: isoDateTimeSchema.optional() })
  .refine((v) => !v.from || !v.to || v.from < v.to, { message: "`from` must be before `to`" });
export type ListSessionsQuery = z.infer<typeof listSessionsQuerySchema>;

export const batchAttendanceQuerySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).default(30),
});
export type BatchAttendanceQuery = z.infer<typeof batchAttendanceQuerySchema>;

const attendanceCountsSchema = z.object(
  Object.fromEntries(attendanceStatusSchema.options.map((s) => [s, z.number().int()])) as Record<
    z.infer<typeof attendanceStatusSchema>,
    z.ZodNumber
  >,
);

/** GET /batches/{id}/attendance (instructors and admins). */
export const batchAttendanceSchema = z.object({
  from: isoDateTimeSchema,
  to: isoDateTimeSchema,
  sessions: z.array(
    z.object({
      id: uuidSchema,
      title: z.string(),
      startsAt: isoDateTimeSchema,
      status: classSessionStatusSchema,
      counts: attendanceCountsSchema,
      recorded: z.number().int(),
    }),
  ),
  students: z.array(
    z.object({
      userId: uuidSchema,
      name: z.string(),
      counts: attendanceCountsSchema,
      sessions: z.number().int(),
      /** Share of recorded sessions attended (present or partial), 0–1; null without records. */
      rate: z.number().min(0).max(1).nullable(),
    }),
  ),
});
export type BatchAttendance = z.infer<typeof batchAttendanceSchema>;

export const batchHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
export type BatchHistoryQuery = z.infer<typeof batchHistoryQuerySchema>;

/** GET /batches/{id}/history: audit entries for the batch, newest first. */
export const batchHistoryEntrySchema = z.object({
  id: uuidSchema,
  action: z.string(),
  actor: batchPersonSchema.nullable(),
  before: z.unknown(),
  after: z.unknown(),
  createdAt: isoDateTimeSchema,
});
export type BatchHistoryEntry = z.infer<typeof batchHistoryEntrySchema>;

export const batchEnvelopeSchema = dataEnvelope(batchSummarySchema);
export const batchListEnvelopeSchema = listEnvelope(batchSummarySchema);
export const batchMemberListEnvelopeSchema = dataEnvelope(z.array(batchMemberSchema));
export const batchMemberEnvelopeSchema = dataEnvelope(batchMemberSchema);
export const batchScheduleEnvelopeSchema = dataEnvelope(batchScheduleSchema);
export const batchScheduleListEnvelopeSchema = dataEnvelope(z.array(batchScheduleSchema));
export const batchSessionListEnvelopeSchema = dataEnvelope(z.array(batchSessionSchema));
export const batchAttendanceEnvelopeSchema = dataEnvelope(batchAttendanceSchema);
export const batchHistoryListEnvelopeSchema = listEnvelope(batchHistoryEntrySchema);
