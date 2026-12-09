import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./columns";
import { recordingStatusEnum } from "./enums";
import { users } from "./auth";
import { classSessions } from "./batches";

/**
 * Host decisions about one participant in one class. They outlive a single connection, so a
 * student whose microphone was revoked (or who was removed) can't undo it by rejoining.
 */
export const classParticipantControls = pgTable(
  "class_participant_controls",
  {
    id: id(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    cameraAllowed: boolean("camera_allowed").notNull().default(true),
    microphoneAllowed: boolean("microphone_allowed").notNull().default(true),
    /** Premium: students share their screen only when a host allows it. */
    screenShareAllowed: boolean("screen_share_allowed").notNull().default(false),
    removedAt: tstz("removed_at"),
    removedBy: uuid("removed_by").references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [uniqueIndex("class_participant_controls_key").on(t.classSessionId, t.userId)],
);

/**
 * One row per LiveKit connection (participant sid), from participant webhooks. Attendance is
 * the union of a student's segments, so two devices or a reconnect never count twice.
 */
export const classAttendanceSegments = pgTable(
  "class_attendance_segments",
  {
    id: id(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    participantSid: text("participant_sid").notNull().unique(),
    joinedAt: tstz("joined_at").notNull(),
    leftAt: tstz("left_at"),
    ...timestamps,
  },
  (t) => [
    index("class_attendance_segments_session_user_idx").on(t.classSessionId, t.userId),
    check(
      "class_attendance_segments_range_check",
      sql`${t.leftAt} is null or ${t.leftAt} >= ${t.joinedAt}`,
    ),
  ],
);

/** A participant's answer to "this class may be recorded" (Premium classes). History is kept in audit logs. */
export const classRecordingConsents = pgTable(
  "class_recording_consents",
  {
    id: id(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    granted: boolean("granted").notNull(),
    decidedAt: tstz("decided_at").notNull(),
    ...timestamps,
  },
  (t) => [uniqueIndex("class_recording_consents_key").on(t.classSessionId, t.userId)],
);

/** A LiveKit Egress recording of a class, written to private storage. Never deleted. */
export const classRecordings = pgTable(
  "class_recordings",
  {
    id: id(),
    classSessionId: uuid("class_session_id")
      .notNull()
      .references(() => classSessions.id, { onDelete: "restrict" }),
    egressId: text("egress_id").notNull().unique(),
    status: recordingStatusEnum("status").notNull().default("starting"),
    startedBy: uuid("started_by").references(() => users.id, { onDelete: "restrict" }),
    stoppedBy: uuid("stopped_by").references(() => users.id, { onDelete: "restrict" }),
    /** Object key in the private recordings bucket. */
    storageKey: text("storage_key").notNull(),
    startedAt: tstz("started_at"),
    endedAt: tstz("ended_at"),
    durationSeconds: integer("duration_seconds"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    // At most one recording in progress per class.
    uniqueIndex("class_recordings_one_active_key")
      .on(t.classSessionId)
      .where(sql`${t.status} in ('starting', 'active', 'stopping')`),
  ],
);

/** LiveKit webhook deliveries already handled, so a redelivery is processed once. */
export const livekitWebhookEvents = pgTable(
  "livekit_webhook_events",
  {
    id: id(),
    eventId: text("event_id").notNull().unique(),
    eventType: text("event_type").notNull(),
    roomName: text("room_name"),
    receivedAt: tstz("received_at").notNull().defaultNow(),
    ...timestamps,
  },
  (t) => [index("livekit_webhook_events_received_idx").on(t.receivedAt)],
);
