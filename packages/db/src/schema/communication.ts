import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  uuid,
  uniqueIndex,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./columns";
import {
  attachmentKindEnum,
  materialKindEnum,
  notificationCategoryEnum,
  pushPlatformEnum,
} from "./enums";
import { sessions, users } from "./auth";
import { batches, classSessions } from "./batches";

export const batchMessages = pgTable(
  "batch_messages",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /** Never empty: an attachment-only message gets a short caption from the service. */
    body: text("body").notNull(),
    replyToId: uuid("reply_to_id").references((): AnyPgColumn => batchMessages.id, {
      onDelete: "restrict",
    }),
    editedAt: tstz("edited_at"),
    /** Soft delete (moderation keeps the row for audit). */
    deletedAt: tstz("deleted_at"),
    deletedBy: uuid("deleted_by").references(() => users.id, { onDelete: "restrict" }),
    ...timestamps,
  },
  (t) => [
    index("batch_messages_batch_created_idx").on(t.batchId, t.createdAt),
    // The realtime feed asks "what changed in this batch since T?".
    index("batch_messages_batch_updated_idx").on(t.batchId, t.updatedAt),
    check("batch_messages_body_check", sql`char_length(${t.body}) between 1 and 4000`),
  ],
);

/**
 * A file attached to a group message. Uploaded first (message_id null), then linked when the
 * message is sent. The bytes live in private storage under `storage_key`.
 */
export const messageAttachments = pgTable(
  "message_attachments",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    messageId: uuid("message_id").references(() => batchMessages.id, { onDelete: "restrict" }),
    uploadedBy: uuid("uploaded_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: attachmentKindEnum("kind").notNull(),
    fileName: text("file_name").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    storageKey: text("storage_key").notNull().unique(),
    ...timestamps,
  },
  (t) => [
    index("message_attachments_message_idx").on(t.messageId),
    index("message_attachments_uploader_idx").on(t.uploadedBy, t.createdAt),
    check("message_attachments_size_check", sql`${t.sizeBytes} > 0`),
    check("message_attachments_name_check", sql`char_length(${t.fileName}) between 1 and 200`),
  ],
);

/** How far each member has read a batch group (drives unread counts). */
export const batchMessageReads = pgTable(
  "batch_message_reads",
  {
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    lastReadAt: tstz("last_read_at").notNull(),
    ...timestamps,
  },
  (t) => [primaryKey({ columns: [t.batchId, t.userId] })],
);

/** Batch announcements, or platform-wide ones when batch_id is null. */
export const announcements = pgTable(
  "announcements",
  {
    id: id(),
    batchId: uuid("batch_id").references(() => batches.id, { onDelete: "restrict" }),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    title: text("title").notNull(),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    publishedAt: tstz("published_at"),
    ...timestamps,
  },
  (t) => [index("announcements_batch_published_idx").on(t.batchId, t.publishedAt)],
);

export const learningMaterials = pgTable(
  "learning_materials",
  {
    id: id(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id, { onDelete: "restrict" }),
    classSessionId: uuid("class_session_id").references(() => classSessions.id, {
      onDelete: "restrict",
    }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    kind: materialKindEnum("kind").notNull(),
    /** Private storage key for uploaded files (served through short-lived signed URLs). */
    storageKey: text("storage_key").unique(),
    /** External URL for link materials. */
    url: text("url"),
    mimeType: text("mime_type"),
    sizeBytes: bigint("size_bytes", { mode: "number" }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: tstz("deleted_at"),
    ...timestamps,
  },
  (t) => [
    index("learning_materials_batch_idx").on(t.batchId, t.createdAt),
    check(
      "learning_materials_source_check",
      sql`(${t.kind} = 'link' and ${t.url} is not null) or (${t.kind} <> 'link' and ${t.storageKey} is not null)`,
    ),
  ],
);

export const notifications = pgTable(
  "notifications",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    category: notificationCategoryEnum("category").notNull(),
    title: text("title").notNull(),
    body: text("body").notNull(),
    data: jsonb("data")
      .notNull()
      .default(sql`'{}'::jsonb`),
    readAt: tstz("read_at"),
    /** Set once the push dispatcher has handled the row (sent, or nothing to send it to). */
    pushHandledAt: tstz("push_handled_at"),
    /** Makes a notification idempotent (for example one renewal reminder per plan and day count). */
    dedupeKey: text("dedupe_key"),
    ...timestamps,
  },
  (t) => [
    index("notifications_user_created_idx").on(t.userId, t.createdAt),
    index("notifications_user_unread_idx")
      .on(t.userId)
      .where(sql`${t.readAt} is null`),
    index("notifications_push_pending_idx")
      .on(t.createdAt)
      .where(sql`${t.pushHandledAt} is null`),
    uniqueIndex("notifications_dedupe_key")
      .on(t.dedupeKey)
      .where(sql`${t.dedupeKey} is not null`),
  ],
);

/**
 * Expo push tokens, one row per device install. A token belongs to the session that registered
 * it: pushes go only to tokens whose session still exists and hasn't expired, so signing out,
 * a password reset or a suspension stops pushes to that device.
 */
export const pushTokens = pgTable(
  "push_tokens",
  {
    id: id(),
    token: text("token").notNull().unique(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => sessions.id, { onDelete: "set null" }),
    platform: pushPlatformEnum("platform").notNull(),
    deviceName: text("device_name"),
    appVersion: text("app_version"),
    lastRegisteredAt: tstz("last_registered_at").notNull().defaultNow(),
    disabledAt: tstz("disabled_at"),
    /** Why the token stopped: signed_out, device_not_registered, replaced. */
    disabledReason: text("disabled_reason"),
    ...timestamps,
  },
  (t) => [
    index("push_tokens_user_active_idx")
      .on(t.userId)
      .where(sql`${t.disabledAt} is null`),
    index("push_tokens_session_idx").on(t.sessionId),
  ],
);
