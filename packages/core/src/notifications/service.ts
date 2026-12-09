import type {
  InboxNotification,
  ListNotificationsQuery,
  MarkNotificationsReadRequest,
  PushDispatchResult,
  PushToken,
  RegisterPushTokenRequest,
} from "@repo/contracts";
import { listNotificationsQuerySchema } from "@repo/contracts";
import { notifications, pushTokens, sessions, users, type Database } from "@repo/db";
import { and, asc, count, desc, eq, gt, gte, inArray, isNull, lt, or } from "drizzle-orm";
import { requireActor, type Actor } from "../auth/context";
import { decodeCursor, encodeCursor } from "../services/pagination";
import { consumeRateLimit } from "../services/rate-limit";
import { notificationPath } from "./paths";
import type { PushMessage, PushProvider } from "./push";

/** Pushes are for things happening now: older notifications stay in the inbox only. */
export const PUSH_WINDOW_MINUTES = 30;
/** Devices per user that receive pushes; registering more retires the oldest. */
export const MAX_PUSH_DEVICES = 10;
const DISPATCH_BATCH = 500;
const REGISTER_LIMIT = { limit: 20, windowSeconds: 60 };

const iso = (d: Date) => d.toISOString();

export function createNotificationService(deps: {
  db: Database;
  push?: PushProvider | null;
  now?: () => Date;
}) {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());

  function toInbox(row: typeof notifications.$inferSelect): InboxNotification {
    return {
      id: row.id,
      category: row.category,
      title: row.title,
      body: row.body,
      path: notificationPath(row.category, row.data),
      createdAt: iso(row.createdAt),
      readAt: row.readAt ? iso(row.readAt) : null,
    };
  }

  async function unreadCount(userId: string): Promise<number> {
    const [row] = await db
      .select({ n: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return row?.n ?? 0;
  }

  return {
    /**
     * Registers (or refreshes) this device's push token for the caller's current session. A token
     * moves with the device: registering it again from another account takes it over.
     */
    async registerToken(
      actorOrNull: Actor | null,
      input: RegisterPushTokenRequest,
    ): Promise<PushToken> {
      const actor = requireActor(actorOrNull);
      const now = clock();
      await consumeRateLimit(db, `push-register:${actor.userId}`, REGISTER_LIMIT, now);
      return db.transaction(async (tx) => {
        const [row] = await tx
          .insert(pushTokens)
          .values({
            token: input.token,
            userId: actor.userId,
            sessionId: actor.sessionId,
            platform: input.platform,
            deviceName: input.deviceName ?? null,
            appVersion: input.appVersion ?? null,
            lastRegisteredAt: now,
          })
          .onConflictDoUpdate({
            target: pushTokens.token,
            set: {
              userId: actor.userId,
              sessionId: actor.sessionId,
              platform: input.platform,
              deviceName: input.deviceName ?? null,
              appVersion: input.appVersion ?? null,
              lastRegisteredAt: now,
              disabledAt: null,
              disabledReason: null,
            },
          })
          .returning();
        // Keep the newest MAX_PUSH_DEVICES active; retire the rest.
        const active = await tx
          .select({ id: pushTokens.id })
          .from(pushTokens)
          .where(and(eq(pushTokens.userId, actor.userId), isNull(pushTokens.disabledAt)))
          .orderBy(desc(pushTokens.lastRegisteredAt), desc(pushTokens.id));
        const stale = active.slice(MAX_PUSH_DEVICES).map((r) => r.id);
        if (stale.length) {
          await tx
            .update(pushTokens)
            .set({ disabledAt: now, disabledReason: "replaced" })
            .where(inArray(pushTokens.id, stale));
        }
        return {
          id: row!.id,
          platform: row!.platform,
          deviceName: row!.deviceName,
          registeredAt: iso(row!.lastRegisteredAt),
        };
      });
    },

    /** Stops pushes to one of the caller's devices (the app calls this before signing out). */
    async unregisterToken(actorOrNull: Actor | null, token: string): Promise<{ removed: boolean }> {
      const actor = requireActor(actorOrNull);
      const rows = await db
        .update(pushTokens)
        .set({ disabledAt: clock(), disabledReason: "signed_out" })
        .where(
          and(
            eq(pushTokens.token, token),
            eq(pushTokens.userId, actor.userId),
            isNull(pushTokens.disabledAt),
          ),
        )
        .returning({ id: pushTokens.id });
      return { removed: rows.length > 0 };
    },

    /** The caller's inbox, newest first. */
    async list(actorOrNull: Actor | null, rawQuery: Partial<ListNotificationsQuery>) {
      const actor = requireActor(actorOrNull);
      const query = listNotificationsQuerySchema.parse(rawQuery);
      const cursor = decodeCursor(query.cursor);
      const rows = await db
        .select()
        .from(notifications)
        .where(
          and(
            eq(notifications.userId, actor.userId),
            query.unread === "true" ? isNull(notifications.readAt) : undefined,
            cursor
              ? or(
                  lt(notifications.createdAt, cursor.createdAt),
                  and(
                    eq(notifications.createdAt, cursor.createdAt),
                    lt(notifications.id, cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(query.limit + 1);
      const more = rows.length > query.limit;
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: page.map(toInbox),
        nextCursor: more && last ? encodeCursor(last) : null,
        unreadCount: await unreadCount(actor.userId),
      };
    },

    /** Marks some (by id) or all of the caller's notifications read. Other users' ids are ignored. */
    async markRead(actorOrNull: Actor | null, input: MarkNotificationsReadRequest) {
      const actor = requireActor(actorOrNull);
      const rows = await db
        .update(notifications)
        .set({ readAt: clock() })
        .where(
          and(
            eq(notifications.userId, actor.userId),
            isNull(notifications.readAt),
            "ids" in input ? inArray(notifications.id, input.ids) : undefined,
          ),
        )
        .returning({ id: notifications.id });
      return { updated: rows.length, unreadCount: await unreadCount(actor.userId) };
    },

    /**
     * Sends pushes for notifications queued in the last PUSH_WINDOW_MINUTES (the outbox).
     * At most once: rows are marked handled before sending, so a crash never pushes twice; the
     * inbox still has them. Only devices whose session is current and whose user is active
     * receive anything. Tokens Expo reports as unregistered are disabled.
     */
    async dispatch(): Promise<PushDispatchResult> {
      const result: PushDispatchResult = {
        notifications: 0,
        sent: 0,
        failed: 0,
        tokensDisabled: 0,
      };
      const push = deps.push;
      if (!push) return result;
      const now = clock();
      const windowStart = new Date(now.getTime() - PUSH_WINDOW_MINUTES * 60_000);

      const claimed = await db.transaction(async (tx) => {
        // Too old to be worth a push: leave them in the inbox only.
        await tx
          .update(notifications)
          .set({ pushHandledAt: now })
          .where(
            and(isNull(notifications.pushHandledAt), lt(notifications.createdAt, windowStart)),
          );
        const rows = await tx
          .select()
          .from(notifications)
          .where(
            and(isNull(notifications.pushHandledAt), gte(notifications.createdAt, windowStart)),
          )
          .orderBy(asc(notifications.createdAt))
          .limit(DISPATCH_BATCH)
          .for("update", { skipLocked: true });
        if (rows.length === 0) return null;
        await tx
          .update(notifications)
          .set({ pushHandledAt: now })
          .where(
            inArray(
              notifications.id,
              rows.map((r) => r.id),
            ),
          );
        const userIds = [...new Set(rows.map((r) => r.userId))];
        const tokens = await tx
          .select({ id: pushTokens.id, token: pushTokens.token, userId: pushTokens.userId })
          .from(pushTokens)
          .innerJoin(sessions, eq(sessions.id, pushTokens.sessionId))
          .innerJoin(users, eq(users.id, pushTokens.userId))
          .where(
            and(
              inArray(pushTokens.userId, userIds),
              isNull(pushTokens.disabledAt),
              eq(sessions.userId, pushTokens.userId),
              gt(sessions.expiresAt, now),
              eq(users.status, "active"),
            ),
          );
        const unread = await tx
          .select({ userId: notifications.userId, n: count() })
          .from(notifications)
          .where(and(inArray(notifications.userId, userIds), isNull(notifications.readAt)))
          .groupBy(notifications.userId);
        return { rows, tokens, unread: new Map(unread.map((u) => [u.userId, u.n])) };
      });
      if (!claimed) return result;
      result.notifications = claimed.rows.length;

      const messages: PushMessage[] = [];
      const tokenIds: string[] = [];
      for (const row of claimed.rows) {
        for (const t of claimed.tokens.filter((t) => t.userId === row.userId)) {
          messages.push({
            to: t.token,
            title: row.title,
            body: row.body,
            data: { path: notificationPath(row.category, row.data), notificationId: row.id },
            sound: "default",
            badge: claimed.unread.get(row.userId) ?? 0,
            priority: row.category === "class" ? "high" : "default",
            channelId: "default",
          });
          tokenIds.push(t.id);
        }
      }
      if (messages.length === 0) return result;

      let tickets;
      try {
        tickets = await push.send(messages);
      } catch (error) {
        console.warn("[push] sending failed; the notifications stay in the inbox", error);
        result.failed = messages.length;
        return result;
      }
      const unregistered = new Set<string>();
      tickets.forEach((ticket, i) => {
        if (ticket.status === "ok") {
          result.sent++;
          return;
        }
        result.failed++;
        if (ticket.details?.error === "DeviceNotRegistered") unregistered.add(tokenIds[i]!);
      });
      if (unregistered.size) {
        const rows = await db
          .update(pushTokens)
          .set({ disabledAt: now, disabledReason: "device_not_registered" })
          .where(and(inArray(pushTokens.id, [...unregistered]), isNull(pushTokens.disabledAt)))
          .returning({ id: pushTokens.id });
        result.tokensDisabled = rows.length;
      }
      return result;
    },
  };
}

export type NotificationService = ReturnType<typeof createNotificationService>;
