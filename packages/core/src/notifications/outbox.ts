import type { NotificationCategory } from "@repo/contracts";
import { notifications, type DbExecutor } from "@repo/db";

export interface NewNotification {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  /** Ids the app turns into a deep link (see paths.ts): classSessionId, batchId, paymentId… */
  data?: Record<string, string>;
  /** Unique across all notifications: a second insert with the same key is skipped. */
  dedupeKey?: string;
}

/**
 * Queues in-app notifications inside the caller's transaction (an outbox): they commit or roll
 * back with the change that caused them, and the push dispatcher sends them afterwards.
 */
export async function queueNotifications(db: DbExecutor, entries: NewNotification[]) {
  if (entries.length === 0) return;
  await db
    .insert(notifications)
    .values(
      entries.map((e) => ({
        userId: e.userId,
        category: e.category,
        title: e.title.slice(0, 120),
        body: e.body.slice(0, 400),
        data: e.data ?? {},
        dedupeKey: e.dedupeKey ?? null,
      })),
    )
    .onConflictDoNothing();
}
