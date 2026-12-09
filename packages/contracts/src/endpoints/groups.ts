import { isoDateTimeSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope, listEnvelope } from "../envelope";
import { attachmentKindSchema, postingModeSchema } from "../enums";
import { batchStatusSchema } from "../entities/batches";

// Batch group communication: /api/v1/groups and /api/v1/batches/{id}/messages|announcements|…

/**
 * Whether the caller may open a group. Enrolled students need an active base subscription
 * (DECISIONS.md D-38); instructors and admins don't.
 */
export const GROUP_ACCESS = ["granted", "subscription_required"] as const;
export const groupAccessSchema = z.enum(GROUP_ACCESS);
export type GroupAccess = z.infer<typeof groupAccessSchema>;

export const GROUP_AUTHOR_ROLES = ["admin", "instructor", "student"] as const;
export const groupAuthorSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  role: z.enum(GROUP_AUTHOR_ROLES),
});
export type GroupAuthor = z.infer<typeof groupAuthorSchema>;

/** Upload limits, shared by clients (to check before uploading) and the server (enforced). */
export const ATTACHMENT_LIMITS = {
  maxBytes: 4 * 1024 * 1024,
  maxPerMessage: 5,
  imageTypes: ["image/jpeg", "image/png", "image/webp"],
  documentTypes: [
    "application/pdf",
    "text/plain",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ],
} as const;

export const groupAttachmentSchema = z.object({
  id: uuidSchema,
  kind: attachmentKindSchema,
  fileName: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int(),
  /** Path under the API origin, e.g. `/api/v1/attachments/{id}`. Needs the caller's auth. */
  url: z.string().startsWith("/api/v1/attachments/"),
});
export type GroupAttachment = z.infer<typeof groupAttachmentSchema>;

export const groupMessageSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  author: groupAuthorSchema,
  /** null once deleted. */
  body: z.string().nullable(),
  replyTo: z
    .object({ id: uuidSchema, authorName: z.string(), preview: z.string().nullable() })
    .nullable(),
  attachments: z.array(groupAttachmentSchema),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  deleted: z.boolean(),
  /** Deleted by an instructor or admin rather than the author. */
  deletedByModerator: z.boolean(),
  mine: z.boolean(),
});
export type GroupMessage = z.infer<typeof groupMessageSchema>;

export const groupAnnouncementSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  author: groupAuthorSchema,
  title: z.string(),
  body: z.string(),
  pinned: z.boolean(),
  publishedAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type GroupAnnouncement = z.infer<typeof groupAnnouncementSchema>;

/** GET /groups: the caller's batch groups with unread counts. */
export const groupSummarySchema = z.object({
  batchId: uuidSchema,
  name: z.string(),
  batchStatus: batchStatusSchema,
  access: groupAccessSchema,
  postingMode: postingModeSchema,
  unreadCount: z.number().int().min(0),
  memberCount: z.number().int().min(0),
  lastMessage: z
    .object({
      id: uuidSchema,
      preview: z.string(),
      authorName: z.string(),
      createdAt: isoDateTimeSchema,
    })
    .nullable(),
});
export type GroupSummary = z.infer<typeof groupSummarySchema>;

/** GET /batches/{id}/group: what the caller may do, plus pinned announcements. */
export const groupDetailSchema = z.object({
  group: groupSummarySchema,
  timeZone: z.string(),
  viewer: z.object({
    role: z.enum(GROUP_AUTHOR_ROLES),
    canPost: z.boolean(),
    canModerate: z.boolean(),
    canAnnounce: z.boolean(),
    mutedUntil: isoDateTimeSchema.nullable(),
    /** Why posting is unavailable, for display; null when the caller can post. */
    postingBlockedReason: z.string().nullable(),
  }),
  announcements: z.array(groupAnnouncementSchema),
  /** Database time of this response: pass it as `since` to the updates feed. */
  serverTime: isoDateTimeSchema,
});
export type GroupDetail = z.infer<typeof groupDetailSchema>;

/** GET /batches/{id}/messages: newest first; follow `page.nextCursor` for older messages. */
export const listGroupMessagesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().max(200).optional(),
});
export type ListGroupMessagesQuery = z.infer<typeof listGroupMessagesQuerySchema>;

/**
 * GET /batches/{id}/messages/updates?since=…: the realtime feed. Returns messages and
 * announcements created or changed since `since` (including deletions). With `wait=true`
 * (default) the server holds the request up to ~25 s until something changes (long polling).
 * Clients pass the previous `serverTime` as the next `since` and merge by id.
 */
export const groupUpdatesQuerySchema = z.object({
  since: isoDateTimeSchema,
  wait: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
});
export type GroupUpdatesQuery = z.input<typeof groupUpdatesQuerySchema>;

export const groupUpdatesSchema = z.object({
  messages: z.array(groupMessageSchema),
  announcements: z.array(groupAnnouncementSchema),
  serverTime: isoDateTimeSchema,
});
export type GroupUpdates = z.infer<typeof groupUpdatesSchema>;

/** POST /batches/{id}/messages. Text, attachments uploaded beforehand, or both. */
export const postGroupMessageRequestSchema = z
  .object({
    body: z.string().trim().max(4000).default(""),
    replyToId: uuidSchema.optional(),
    attachmentIds: z
      .array(uuidSchema)
      .max(ATTACHMENT_LIMITS.maxPerMessage)
      .default([])
      .refine((ids) => new Set(ids).size === ids.length, { message: "Duplicate attachment" }),
  })
  .strict()
  .refine((v) => v.body.length > 0 || v.attachmentIds.length > 0, {
    message: "Write a message or attach a file",
    path: ["body"],
  });
export type PostGroupMessageRequest = z.input<typeof postGroupMessageRequestSchema>;

/** POST /batches/{id}/messages/read: marks the group read up to `lastReadAt` (default: now). */
export const markGroupReadRequestSchema = z
  .object({ lastReadAt: isoDateTimeSchema.optional() })
  .strict();
export type MarkGroupReadRequest = z.infer<typeof markGroupReadRequestSchema>;

/** POST /batches/{id}/announcements (assigned instructors and admins). */
export const createAnnouncementRequestSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    body: z.string().trim().min(1).max(4000),
    pinned: z.boolean().default(true),
  })
  .strict();
export type CreateAnnouncementRequest = z.input<typeof createAnnouncementRequestSchema>;

/** PATCH /batches/{id}/announcements/{announcementId}: pin or unpin. */
export const updateAnnouncementRequestSchema = z.object({ pinned: z.boolean() }).strict();
export type UpdateAnnouncementRequest = z.infer<typeof updateAnnouncementRequestSchema>;

/** POST /batches/{id}/members/{userId}/mute. Instructors mute students; admins anyone but admins. */
export const muteMemberRequestSchema = z
  .object({
    minutes: z
      .number()
      .int()
      .min(5)
      .max(30 * 24 * 60),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type MuteMemberRequest = z.infer<typeof muteMemberRequestSchema>;

export const groupListEnvelopeSchema = dataEnvelope(z.array(groupSummarySchema));
export const groupDetailEnvelopeSchema = dataEnvelope(groupDetailSchema);
export const groupMessageEnvelopeSchema = dataEnvelope(groupMessageSchema);
export const groupMessageListEnvelopeSchema = listEnvelope(groupMessageSchema);
export const groupUpdatesEnvelopeSchema = dataEnvelope(groupUpdatesSchema);
export const groupAttachmentEnvelopeSchema = dataEnvelope(groupAttachmentSchema);
export const groupAnnouncementEnvelopeSchema = dataEnvelope(groupAnnouncementSchema);
export const groupAnnouncementListEnvelopeSchema = dataEnvelope(z.array(groupAnnouncementSchema));

/** Result of muting or unmuting a member. `mutedUntil` is null when unmuted. */
export const groupMuteSchema = z.object({
  userId: uuidSchema,
  mutedUntil: isoDateTimeSchema.nullable(),
});
export type GroupMute = z.infer<typeof groupMuteSchema>;

/** Result of marking a group read. */
export const groupReadSchema = z.object({ lastReadAt: isoDateTimeSchema });
export type GroupRead = z.infer<typeof groupReadSchema>;

export const groupMuteEnvelopeSchema = dataEnvelope(groupMuteSchema);
export const groupReadEnvelopeSchema = dataEnvelope(groupReadSchema);
