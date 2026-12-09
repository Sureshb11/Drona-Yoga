import type { GroupMessage, GroupUpdates } from "@repo/contracts";
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "./errors";
import { mergeMessages, runGroupFeed } from "./group-feed";

const msg = (id: string, createdAt: string, extra: Partial<GroupMessage> = {}): GroupMessage => ({
  id,
  batchId: "b",
  author: { id: "u", name: "Meera", role: "instructor" },
  body: id,
  replyTo: null,
  attachments: [],
  createdAt,
  updatedAt: createdAt,
  deleted: false,
  deletedByModerator: false,
  mine: false,
  ...extra,
});

const updates = (serverTime: string, messages: GroupMessage[] = []): GroupUpdates => ({
  messages,
  announcements: [],
  serverTime,
});

describe("mergeMessages", () => {
  it("adds new messages in chat order and replaces older copies", () => {
    const a = msg("a", "2026-12-08T10:00:00.000Z");
    const b = msg("b", "2026-12-08T10:01:00.000Z");
    const merged = mergeMessages([b], [a]);
    expect(merged.map((m) => m.id)).toEqual(["a", "b"]);
    const deleted = { ...a, body: null, deleted: true, updatedAt: "2026-12-08T10:05:00.000Z" };
    expect(mergeMessages(merged, [deleted])[0]).toMatchObject({ id: "a", deleted: true });
    // A stale copy never overwrites a newer one.
    expect(mergeMessages([deleted], [a])[0]!.deleted).toBe(true);
  });
});

describe("runGroupFeed", () => {
  it("passes each serverTime as the next since and stops when aborted", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const responses = [updates("t1", [msg("x", "2026-12-08T10:00:00.000Z")]), updates("t2")];
    const client = {
      groups: {
        updates: vi.fn(async (_batch: string, query: { since: string }) => {
          calls.push(query.since);
          const next = responses.shift();
          if (!next) {
            controller.abort();
            throw new ApiError({ code: "NETWORK_ERROR", message: "aborted", status: 0 });
          }
          return next;
        }),
      },
    } as never;
    const onUpdates = vi.fn();
    const last = await runGroupFeed({
      client,
      batchId: "b",
      since: "t0",
      signal: controller.signal,
      onUpdates,
    });
    expect(calls).toEqual(["t0", "t1", "t2"]);
    expect(onUpdates).toHaveBeenCalledTimes(1); // empty updates are not reported
    expect(last).toBe("t2");
  });

  it("retries after network errors and reports the connection state", async () => {
    const controller = new AbortController();
    let attempt = 0;
    const client = {
      groups: {
        updates: vi.fn(async () => {
          attempt += 1;
          if (attempt === 1) throw new ApiError({ code: "NETWORK_ERROR", message: "x", status: 0 });
          controller.abort();
          return updates("t1");
        }),
      },
    } as never;
    const states: boolean[] = [];
    await runGroupFeed({
      client,
      batchId: "b",
      since: "t0",
      signal: controller.signal,
      onUpdates: () => {},
      onConnectionChange: (c) => states.push(c),
      sleep: async () => {},
    });
    expect(attempt).toBe(2);
    expect(states).toEqual([false]);
  });

  it("stops when access is lost", async () => {
    const lost = new ApiError({ code: "SUBSCRIPTION_REQUIRED", message: "Subscribe", status: 403 });
    const client = { groups: { updates: vi.fn(async () => Promise.reject(lost)) } } as never;
    const onAccessLost = vi.fn();
    await runGroupFeed({
      client,
      batchId: "b",
      since: "t0",
      signal: new AbortController().signal,
      onUpdates: () => {},
      onAccessLost,
    });
    expect(onAccessLost).toHaveBeenCalledWith(lost);
  });
});
