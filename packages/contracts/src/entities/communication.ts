import { httpUrlSchema, isoDateTimeSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";

export const messageSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  authorId: uuidSchema,
  body: z.string().trim().min(1).max(4000),
  createdAt: isoDateTimeSchema,
  replyToId: uuidSchema.nullable(),
});
export type Message = z.infer<typeof messageSchema>;

export const announcementSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  authorId: uuidSchema,
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().min(1).max(4000),
  pinned: z.boolean(),
  publishedAt: isoDateTimeSchema,
});
export type Announcement = z.infer<typeof announcementSchema>;

export const MATERIAL_KINDS = ["pdf", "video", "audio", "image", "link"] as const;
export const materialKindSchema = z.enum(MATERIAL_KINDS);
export type MaterialKind = z.infer<typeof materialKindSchema>;

export const materialSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  classSessionId: uuidSchema.nullable(),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(400),
  kind: materialKindSchema,
  sizeBytes: z.number().int().positive().nullable(),
  durationMinutes: z.number().int().positive().nullable(),
  url: httpUrlSchema.nullable(),
  createdBy: uuidSchema,
  createdAt: isoDateTimeSchema,
});
export type Material = z.infer<typeof materialSchema>;

export const notificationSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
  title: z.string().trim().min(1).max(120),
  body: z.string().trim().max(400),
  href: z.string().startsWith("/").nullable(),
  createdAt: isoDateTimeSchema,
  readAt: isoDateTimeSchema.nullable(),
});
export type Notification = z.infer<typeof notificationSchema>;
