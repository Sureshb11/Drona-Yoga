import type { NotificationCategory } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";

const id = (value: unknown): string | null => {
  const parsed = uuidSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
};

/**
 * The in-app route a notification opens (the mobile app's paths). Built only from validated ids,
 * so a notification can never point outside the app.
 */
export function notificationPath(category: NotificationCategory, data: unknown): string | null {
  const d = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  const classId = id(d.classSessionId);
  if (classId) return `/classes/${classId}`;
  const paymentId = id(d.paymentId);
  if (paymentId) return `/membership/${paymentId}`;
  const batchId = id(d.batchId);
  if (batchId) return d.announcementId ? `/groups/${batchId}` : `/batches/${batchId}`;
  if (category === "billing") return "/membership";
  return null;
}
