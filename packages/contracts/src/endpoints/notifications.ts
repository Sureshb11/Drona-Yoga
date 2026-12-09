import { isoDateTimeSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope, listEnvelope } from "../envelope";
import { notificationCategorySchema, pushPlatformSchema } from "../enums";

// /api/v1/me/notifications and /api/v1/me/push-tokens: the in-app inbox and push registration.

/** Expo push tokens: `ExponentPushToken[…]` (or the newer `ExpoPushToken[…]`). */
export const expoPushTokenSchema = z
  .string()
  .trim()
  .regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,100}\]$/, "Not an Expo push token");

/**
 * POST /api/v1/me/push-tokens: registers this device for the signed-in session. Pushes stop when
 * the session ends (sign-out, expiry or suspension), so a shared or resold device stops receiving.
 */
export const registerPushTokenRequestSchema = z
  .object({
    token: expoPushTokenSchema,
    platform: pushPlatformSchema,
    deviceName: z.string().trim().max(100).optional(),
    appVersion: z.string().trim().max(40).optional(),
  })
  .strict();
export type RegisterPushTokenRequest = z.infer<typeof registerPushTokenRequestSchema>;

export const pushTokenSchema = z.object({
  id: uuidSchema,
  platform: pushPlatformSchema,
  deviceName: z.string().nullable(),
  registeredAt: isoDateTimeSchema,
});
export type PushToken = z.infer<typeof pushTokenSchema>;

/** One entry in the caller's inbox. `path` is an in-app route (never an external URL). */
export const inboxNotificationSchema = z.object({
  id: uuidSchema,
  category: notificationCategorySchema,
  title: z.string(),
  body: z.string(),
  path: z.string().startsWith("/").nullable(),
  createdAt: isoDateTimeSchema,
  readAt: isoDateTimeSchema.nullable(),
});
export type InboxNotification = z.infer<typeof inboxNotificationSchema>;

export const listNotificationsQuerySchema = z.object({
  unread: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListNotificationsQuery = z.infer<typeof listNotificationsQuerySchema>;

/** POST /api/v1/me/notifications/read: mark some (by id) or all of the caller's entries read. */
export const markNotificationsReadRequestSchema = z.union([
  z.object({ ids: z.array(uuidSchema).min(1).max(100) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);
export type MarkNotificationsReadRequest = z.infer<typeof markNotificationsReadRequestSchema>;

export const notificationListEnvelopeSchema = listEnvelope(inboxNotificationSchema).extend({
  unreadCount: z.number().int(),
});
export const pushTokenEnvelopeSchema = dataEnvelope(pushTokenSchema);
export const markNotificationsReadEnvelopeSchema = dataEnvelope(
  z.object({ updated: z.number().int(), unreadCount: z.number().int() }),
);
export const unregisterPushTokenEnvelopeSchema = dataEnvelope(z.object({ removed: z.boolean() }));

/** Result of one push dispatch run (cron and tests). */
export const pushDispatchResultSchema = z.object({
  notifications: z.number().int(),
  sent: z.number().int(),
  failed: z.number().int(),
  tokensDisabled: z.number().int(),
});
export type PushDispatchResult = z.infer<typeof pushDispatchResultSchema>;
