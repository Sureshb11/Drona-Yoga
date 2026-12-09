import { isoDateTimeSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope } from "../envelope";
import { attendanceStatusSchema, classSessionStatusSchema, classroomModeSchema } from "../enums";
import {
  classroomAccessSchema,
  classroomLimitSchema,
  classroomPermissionsSchema,
  classroomRoleSchema,
} from "../entities/classroom";
import { batchPersonSchema } from "./batches";

// /api/v1/classes/*: the live classroom (one engine for Regular, Interactive and Premium).

export const RECORDING_STATUSES = [
  "starting",
  "active",
  "stopping",
  "completed",
  "failed",
] as const;
export const recordingStatusSchema = z.enum(RECORDING_STATUSES);
export type RecordingStatus = z.infer<typeof recordingStatusSchema>;

export const RECORDING_CONSENTS = ["granted", "declined"] as const;
export const recordingConsentSchema = z.enum(RECORDING_CONSENTS);
export type RecordingConsent = z.infer<typeof recordingConsentSchema>;

/** A class as one viewer sees it, with what they may do right now. */
export const classDetailSchema = z.object({
  id: uuidSchema,
  batch: z.object({ id: uuidSchema, name: z.string(), timeZone: z.string() }),
  title: z.string(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  mode: classroomModeSchema,
  status: classSessionStatusSchema,
  instructor: batchPersonSchema.nullable(),
  startedAt: isoDateTimeSchema.nullable(),
  endedAt: isoDateTimeSchema.nullable(),
  cancelledReason: z.string().nullable(),
  /** When students may first join (the join window opens before the start time). */
  joinOpensAt: isoDateTimeSchema,
  locked: z.boolean(),
  recording: z.object({ active: z.boolean(), startedAt: isoDateTimeSchema.nullable() }),
  viewer: z.object({
    role: classroomRoleSchema,
    access: classroomAccessSchema,
    canStart: z.boolean(),
    canEnd: z.boolean(),
    /** Asked before joining a Premium class, which may be recorded. */
    recordingConsent: recordingConsentSchema.nullable(),
  }),
  serverTime: isoDateTimeSchema,
});
export type ClassDetail = z.infer<typeof classDetailSchema>;

/** Upcoming and recent classes across the caller's batches. */
export const classListItemSchema = z.object({
  id: uuidSchema,
  batch: z.object({ id: uuidSchema, name: z.string(), timeZone: z.string() }),
  title: z.string(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  mode: classroomModeSchema,
  status: classSessionStatusSchema,
  instructor: batchPersonSchema.nullable(),
  role: classroomRoleSchema,
});
export type ClassListItem = z.infer<typeof classListItemSchema>;

export const listClassesQuerySchema = z.object({
  from: isoDateTimeSchema.optional(),
  to: isoDateTimeSchema.optional(),
});
export type ListClassesQuery = z.infer<typeof listClassesQuerySchema>;

/**
 * Credentials to connect to the class room. The token is short-lived, scoped to this one room
 * and carries only the grants in `permissions`; request a new one to rejoin after it expires.
 */
export const classJoinSchema = z.object({
  serverUrl: z.url({ protocol: /^wss?$/ }),
  token: z.string().min(1),
  expiresAt: isoDateTimeSchema,
  identity: uuidSchema,
  permissions: classroomPermissionsSchema,
  limitedBy: classroomLimitSchema.nullable(),
  class: classDetailSchema,
});
export type ClassJoin = z.infer<typeof classJoinSchema>;

export const raiseHandRequestSchema = z.object({ raised: z.boolean() }).strict();
export type RaiseHandRequest = z.infer<typeof raiseHandRequestSchema>;

export const recordingConsentRequestSchema = z.object({ granted: z.boolean() }).strict();
export type RecordingConsentRequest = z.infer<typeof recordingConsentRequestSchema>;

export const PUBLISH_SOURCES = ["camera", "microphone", "screen_share"] as const;
export const publishSourceSchema = z.enum(PUBLISH_SOURCES);
export type PublishSource = z.infer<typeof publishSourceSchema>;

/** Host action on one participant (by user id). */
export const participantActionRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("mute"), source: publishSourceSchema }).strict(),
  z.object({ action: z.literal("lower_hand") }).strict(),
  z.object({ action: z.literal("remove") }).strict(),
  z.object({ action: z.literal("readmit") }).strict(),
  z
    .object({
      action: z.literal("set_devices"),
      camera: z.boolean().optional(),
      microphone: z.boolean().optional(),
      screenShare: z.boolean().optional(),
    })
    .strict(),
]);
export type ParticipantActionRequest = z.infer<typeof participantActionRequestSchema>;

/** Host action on the whole room. */
export const classControlRequestSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("lock"), locked: z.boolean() }).strict(),
  z.object({ action: z.literal("mute_all") }).strict(),
  z.object({ action: z.literal("lower_all_hands") }).strict(),
  z.object({ action: z.literal("spotlight"), userId: uuidSchema.nullable() }).strict(),
]);
export type ClassControlRequest = z.infer<typeof classControlRequestSchema>;

export const recordingRequestSchema = z.object({ action: z.enum(["start", "stop"]) }).strict();
export type RecordingRequest = z.infer<typeof recordingRequestSchema>;

export const classRecordingSchema = z.object({
  id: uuidSchema,
  status: recordingStatusSchema,
  startedAt: isoDateTimeSchema.nullable(),
  endedAt: isoDateTimeSchema.nullable(),
  durationSeconds: z.number().int().nullable(),
});
export type ClassRecording = z.infer<typeof classRecordingSchema>;

/** One student's attendance for a class: final once the class has ended, live before that. */
export const classAttendanceEntrySchema = z.object({
  student: batchPersonSchema,
  status: attendanceStatusSchema.nullable(),
  connectedSeconds: z.number().int(),
  joinedAt: isoDateTimeSchema.nullable(),
  leftAt: isoDateTimeSchema.nullable(),
  inRoom: z.boolean(),
  corrected: z.boolean(),
  correctionReason: z.string().nullable(),
});
export type ClassAttendanceEntry = z.infer<typeof classAttendanceEntrySchema>;

export const classAttendanceSchema = z.object({
  classId: uuidSchema,
  status: classSessionStatusSchema,
  /** True once the class has ended and statuses are recorded. */
  final: z.boolean(),
  thresholdPercent: z.number().int(),
  scheduledSeconds: z.number().int(),
  entries: z.array(classAttendanceEntrySchema),
});
export type ClassAttendance = z.infer<typeof classAttendanceSchema>;

export const correctAttendanceRequestSchema = z
  .object({
    status: attendanceStatusSchema,
    reason: z.string().trim().min(3, "Give a short reason").max(500),
  })
  .strict();
export type CorrectAttendanceRequest = z.infer<typeof correctAttendanceRequestSchema>;

export const classDetailEnvelopeSchema = dataEnvelope(classDetailSchema);
export const classListEnvelopeSchema = dataEnvelope(z.array(classListItemSchema));
export const classJoinEnvelopeSchema = dataEnvelope(classJoinSchema);
export const classRecordingEnvelopeSchema = dataEnvelope(classRecordingSchema);
export const classAttendanceEnvelopeSchema = dataEnvelope(classAttendanceSchema);
export const classAttendanceEntryEnvelopeSchema = dataEnvelope(classAttendanceEntrySchema);
export const classActionEnvelopeSchema = dataEnvelope(z.object({ ok: z.literal(true) }));
export const raiseHandEnvelopeSchema = dataEnvelope(z.object({ raised: z.boolean() }));

// ── Attendance history (students) ────────────────────────────────────────────

/** GET /api/v1/me/attendance: the caller's recorded attendance, newest class first. */
export const myAttendanceEntrySchema = z.object({
  id: uuidSchema,
  class: z.object({
    id: uuidSchema,
    title: z.string(),
    startsAt: isoDateTimeSchema,
    endsAt: isoDateTimeSchema,
    mode: classroomModeSchema,
  }),
  batch: z.object({ id: uuidSchema, name: z.string() }),
  status: attendanceStatusSchema,
  connectedSeconds: z.number().int(),
  scheduledSeconds: z.number().int(),
  corrected: z.boolean(),
});
export type MyAttendanceEntry = z.infer<typeof myAttendanceEntrySchema>;

export const attendanceSummarySchema = z.object({
  total: z.number().int(),
  present: z.number().int(),
  partial: z.number().int(),
  absent: z.number().int(),
  excused: z.number().int(),
  /** (present + half of partial) ÷ (total − excused), 0–1; null with nothing to count. */
  rate: z.number().min(0).max(1).nullable(),
});
export type AttendanceSummary = z.infer<typeof attendanceSummarySchema>;

export const listMyAttendanceQuerySchema = z.object({
  batchId: uuidSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListMyAttendanceQuery = z.infer<typeof listMyAttendanceQuerySchema>;

export const myAttendanceEnvelopeSchema = z.object({
  data: z.array(myAttendanceEntrySchema),
  page: z.object({ nextCursor: z.string().nullable() }),
  summary: attendanceSummarySchema,
});
export type MyAttendancePage = z.infer<typeof myAttendanceEnvelopeSchema>;
