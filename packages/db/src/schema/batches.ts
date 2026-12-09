import { sql } from "drizzle-orm";
import {
  check,
  date,
  index,
  integer,
  pgTable,
  smallint,
  text,
  time,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./columns";
import {
  attendanceStatusEnum,
  batchMemberRoleEnum,
  batchStatusEnum,
  classSessionStatusEnum,
  classroomModeEnum,
  experienceLevelEnum,
  membershipStatusEnum,
  postingModeEnum,
} from "./enums";
import { users } from "./auth";

export const batches = pgTable(
  "batches",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description").notNull().default(""),
    /** null = open to all levels. */
    level: experienceLevelEnum("level"),
    timeZone: text("time_zone").notNull().default("Asia/Kolkata"),
    capacity: integer("capacity").notNull(),
    defaultMode: classroomModeEnum("default_mode").notNull().default("regular"),
    status: batchStatusEnum("status").notNull().default("draft"),
    startsOn: date("starts_on", { mode: "string" }),
    /** Who may post in the batch group. */
    postingMode: postingModeEnum("posting_mode").notNull().default("everyone"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [
    index("batches_status_idx").on(t.status),
    check("batches_capacity_check", sql`${t.capacity} between 1 and 500`),
  ],
);

/**
 * Instructors and students in a batch. History is kept: leaving or removal changes `status`,
 * rows are never deleted. Partial unique indexes enforce one live membership per (batch, user)
 * and one active primary instructor per batch.
 */
export const batchMembers = pgTable(
  "batch_members",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    memberRole: batchMemberRoleEnum("member_role").notNull(),
    status: membershipStatusEnum("status").notNull().default("active"),
    addedBy: uuid("added_by").references(() => users.id, { onDelete: "restrict" }),
    joinedAt: tstz("joined_at"),
    leftAt: tstz("left_at"),
    /** Group-chat mute set by an instructor or admin; posting is blocked until then. */
    mutedUntil: tstz("muted_until"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("batch_members_live_key")
      .on(t.batchId, t.userId)
      .where(sql`${t.status} in ('requested', 'active')`),
    uniqueIndex("batch_members_one_primary_key")
      .on(t.batchId)
      .where(sql`${t.memberRole} = 'primary_instructor' and ${t.status} = 'active'`),
    index("batch_members_user_id_idx").on(t.userId, t.status),
  ],
);

/** Recurring weekly rule (in the batch's time zone) that generates class sessions. */
export const classSchedules = pgTable(
  "class_schedules",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    /** 0 = Sunday … 6 = Saturday. */
    weekdays: smallint("weekdays").array().notNull(),
    startTime: time("start_time").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    mode: classroomModeEnum("mode").notNull().default("regular"),
    validFrom: date("valid_from", { mode: "string" }).notNull(),
    validUntil: date("valid_until", { mode: "string" }),
    ...timestamps,
  },
  (t) => [
    index("class_schedules_batch_id_idx").on(t.batchId),
    check("class_schedules_duration_check", sql`${t.durationMinutes} between 15 and 240`),
    check("class_schedules_weekdays_check", sql`cardinality(${t.weekdays}) between 1 and 7`),
    check(
      "class_schedules_valid_range_check",
      sql`${t.validUntil} is null or ${t.validUntil} >= ${t.validFrom}`,
    ),
  ],
);

export const classSessions = pgTable(
  "class_sessions",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    /** null for ad-hoc sessions. */
    scheduleId: uuid("schedule_id").references(() => classSchedules.id, { onDelete: "restrict" }),
    instructorId: uuid("instructor_id").references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    mode: classroomModeEnum("mode").notNull(),
    status: classSessionStatusEnum("status").notNull().default("scheduled"),
    /** Unguessable LiveKit room name, assigned when the class starts. */
    roomName: text("room_name").unique(),
    startedAt: tstz("started_at"),
    endedAt: tstz("ended_at"),
    cancelledReason: text("cancelled_reason"),
    /** Set while a host has locked the room: students can't join until it is unlocked. */
    lockedAt: tstz("locked_at"),
    ...timestamps,
  },
  (t) => [
    // Makes the session generator idempotent.
    uniqueIndex("class_sessions_schedule_start_key").on(t.scheduleId, t.startsAt),
    index("class_sessions_batch_starts_idx").on(t.batchId, t.startsAt),
    index("class_sessions_starts_at_idx").on(t.startsAt),
    check("class_sessions_time_range_check", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

export const attendanceRecords = pgTable(
  "attendance_records",
  {
    id: id(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: attendanceStatusEnum("status").notNull(),
    connectedSeconds: integer("connected_seconds").notNull().default(0),
    joinedAt: tstz("joined_at"),
    leftAt: tstz("left_at"),
    correctedBy: uuid("corrected_by").references(() => users.id, { onDelete: "restrict" }),
    correctionReason: text("correction_reason"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("attendance_records_session_student_key").on(t.classSessionId, t.studentId),
    index("attendance_records_student_idx").on(t.studentId),
    check("attendance_records_seconds_check", sql`${t.connectedSeconds} >= 0`),
  ],
);
