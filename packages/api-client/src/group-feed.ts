import type { GroupAnnouncement, GroupMessage, GroupUpdates } from "@repo/contracts";
import type { ApiClient } from "./client";
import { ApiError } from "./errors";

/**
 * Client-side mirror of a batch group. The server is the source of truth (persisted messages);
 * these helpers only keep a local copy current. Platform-agnostic: used by web and mobile.
 */

/** Merge by id; the newer `updatedAt` wins, so edits and deletions replace older copies. */
export function mergeById<T extends { id: string; updatedAt: string }>(
  current: readonly T[],
  incoming: readonly T[],
  order: (a: T, b: T) => number,
): T[] {
  if (incoming.length === 0) return current as T[];
  const byId = new Map(current.map((item) => [item.id, item]));
  for (const item of incoming) {
    const existing = byId.get(item.id);
    if (!existing || existing.updatedAt <= item.updatedAt) byId.set(item.id, item);
  }
  return [...byId.values()].sort(order);
}

/** Oldest first (chat order). Ties broken by id so the order is stable. */
export const messageOrder = (a: GroupMessage, b: GroupMessage) =>
  a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt);

/** Newest first. */
export const announcementOrder = (a: GroupAnnouncement, b: GroupAnnouncement) =>
  b.publishedAt.localeCompare(a.publishedAt);

export const mergeMessages = (
  current: readonly GroupMessage[],
  incoming: readonly GroupMessage[],
) => mergeById(current, incoming, messageOrder);

export const mergeAnnouncements = (
  current: readonly GroupAnnouncement[],
  incoming: readonly GroupAnnouncement[],
) => mergeById(current, incoming, announcementOrder);

/** Errors that mean the caller can no longer read the group: stop polling and say why. */
export const ACCESS_LOST_CODES = ["SUBSCRIPTION_REQUIRED", "NOT_FOUND", "UNAUTHENTICATED"] as const;

export interface GroupFeedOptions {
  client: Pick<ApiClient, "groups">;
  batchId: string;
  /** The `serverTime` from the group detail (or the last update). */
  since: string;
  signal: AbortSignal;
  onUpdates: (updates: GroupUpdates) => void;
  onConnectionChange?: (connected: boolean) => void;
  onAccessLost?: (error: ApiError) => void;
  /** Wait before retrying after a network or server error. */
  retryMs?: number;
  /** Injectable for tests. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
}

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}

/**
 * Long-polls the group's updates feed until `signal` aborts or access is lost. Each response's
 * `serverTime` becomes the next `since`, so nothing is missed between polls (D-36).
 * Resolves with the last `since`, so a paused feed (app in background) can resume from it.
 */
export async function runGroupFeed(options: GroupFeedOptions): Promise<string> {
  const { client, batchId, signal, onUpdates } = options;
  const sleep = options.sleep ?? abortableSleep;
  let since = options.since;
  let connected = true;
  const setConnected = (value: boolean) => {
    if (value === connected) return;
    connected = value;
    options.onConnectionChange?.(value);
  };

  while (!signal.aborted) {
    try {
      const updates = await client.groups.updates(batchId, { since, wait: true }, signal);
      if (signal.aborted) break;
      setConnected(true);
      since = updates.serverTime;
      if (updates.messages.length > 0 || updates.announcements.length > 0) onUpdates(updates);
    } catch (error) {
      if (signal.aborted) break;
      if (
        error instanceof ApiError &&
        (ACCESS_LOST_CODES as readonly string[]).includes(error.code)
      ) {
        options.onAccessLost?.(error);
        break;
      }
      setConnected(false);
      await sleep(options.retryMs ?? 3_000, signal);
    }
  }
  return since;
}
