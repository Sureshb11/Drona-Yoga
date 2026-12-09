import { registerPushTokenRequestSchema } from "@repo/contracts";
import {
  attendanceRecords,
  batches,
  classSessions,
  notifications,
  pushTokens,
  sessions,
  users,
} from "@repo/db";
import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { LiveKitConfig } from "../classroom/livekit";
import { seedEmail } from "../seed/development";
import { createFakeLiveKitGateway } from "../testing/fake-livekit";
import { createFakePush, type FakePush } from "../testing/fake-push";
import { createSeededTestCore, createSignedInUser, createTestCore, meta } from "../testing/harness";
import { notificationPath } from "./paths";
import { MAX_PUSH_DEVICES } from "./service";

// Push registration, the notification outbox and its dispatcher, the inbox, and attendance
// history, against a migrated database with the development seed.
// Morning Hatha Flow (Meera): Ananya, Rahul, Kavya, Vikram.

const CONFIG: LiveKitConfig = {
  url: "wss://example.livekit.cloud",
  apiKey: "APItestkey",
  apiSecret: "test-livekit-secret-that-is-long-enough-000",
};
const MIN = 60_000;

type Seeded = Awaited<ReturnType<typeof createSeededTestCore>>;
let t: Seeded;
let push: FakePush;
let clock: Date;
let morning: string;
let seq = 0;

const token = (label: string) => `ExponentPushToken[${label}-${++seq}-abcdefgh]`;

async function register(local: string, label = local) {
  const actor = await t.as(local);
  const value = token(label);
  await t.core.notifications.registerToken(actor, { token: value, platform: "ios" });
  return value;
}

async function newClass(inMinutes = 5) {
  const [meera] = await t.core.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seedEmail("meera.iyer")));
  const startsAt = new Date(clock.getTime() + inMinutes * MIN);
  const [row] = await t.core.db
    .insert(classSessions)
    .values({
      batchId: morning,
      instructorId: meera!.id,
      title: "Sunrise flow",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * MIN),
      mode: "regular",
    })
    .returning({ id: classSessions.id });
  return row!.id;
}

beforeAll(async () => {
  clock = new Date();
  push = createFakePush();
  t = await createSeededTestCore({
    livekit: { config: CONFIG, gateway: createFakeLiveKitGateway().gateway },
    push: push.provider,
    now: () => clock,
  });
  const [batch] = await t.core.db
    .select({ id: batches.id })
    .from(batches)
    .where(eq(batches.name, "Morning Hatha Flow"));
  morning = batch!.id;
  // Seeded notifications were just created; with no devices registered they are handled silently.
  await t.core.notifications.dispatch();
});

describe("push registration", () => {
  it("accepts only Expo push tokens", () => {
    expect(
      registerPushTokenRequestSchema.safeParse({ token: "fcm:abc", platform: "android" }).success,
    ).toBe(false);
    expect(
      registerPushTokenRequestSchema.safeParse({
        token: "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
        platform: "android",
      }).success,
    ).toBe(true);
  });

  it("binds a device to the current session, and lets it move to another account", async () => {
    const value = await register("ananya.rao", "shared");
    const ananya = await t.as("ananya.rao");
    const rahul = await t.as("rahul.verma");
    const [row] = await t.core.db.select().from(pushTokens).where(eq(pushTokens.token, value));
    expect(row).toMatchObject({ userId: ananya.userId, sessionId: ananya.sessionId });

    await t.core.notifications.registerToken(rahul, { token: value, platform: "android" });
    const [moved] = await t.core.db.select().from(pushTokens).where(eq(pushTokens.token, value));
    expect(moved).toMatchObject({ userId: rahul.userId, platform: "android", disabledAt: null });

    expect(await t.core.notifications.unregisterToken(ananya, value)).toEqual({ removed: false });
    expect(await t.core.notifications.unregisterToken(rahul, value)).toEqual({ removed: true });
  });

  it(`keeps at most ${MAX_PUSH_DEVICES} active devices per account`, async () => {
    const { actor } = await createSignedInUser(t.core, "many.devices@example.com");
    for (let i = 0; i < MAX_PUSH_DEVICES + 2; i++) {
      await t.core.notifications.registerToken(actor, { token: token("device"), platform: "ios" });
    }
    const rows = await t.core.db
      .select()
      .from(pushTokens)
      .where(eq(pushTokens.userId, actor.userId));
    expect(rows.filter((r) => r.disabledAt === null)).toHaveLength(MAX_PUSH_DEVICES);
    expect(rows.filter((r) => r.disabledReason === "replaced")).toHaveLength(2);
  });
});

describe("push dispatch", () => {
  it("pushes a class going live to signed-in devices in the batch, once", async () => {
    const ananya = await register("ananya.rao");
    const rahul = await register("rahul.verma");
    const vikram = await register("vikram.shah");
    await t.core.notifications.unregisterToken(await t.as("vikram.shah"), vikram);
    const kavya = await register("kavya.nair");
    // Kavya's session has ended (signed out elsewhere, expired or reset): no pushes for it.
    await t.core.db
      .update(sessions)
      .set({ expiresAt: new Date(clock.getTime() - MIN) })
      .where(eq(sessions.id, (await t.as("kavya.nair")).sessionId));
    push.unregistered.add(rahul);

    const classId = await newClass();
    await t.core.classroom.start(await t.as("meera.iyer"), classId, meta());
    push.sent.length = 0;
    const result = await t.core.notifications.dispatch();

    expect(push.sent.map((m) => m.to).sort()).toEqual([ananya, rahul].sort());
    expect(push.sent[0]).toMatchObject({
      title: "Morning Hatha Flow is live",
      priority: "high",
      data: { path: `/classes/${classId}` },
    });
    expect(push.sent.map((m) => m.to)).not.toContain(vikram);
    expect(push.sent.map((m) => m.to)).not.toContain(kavya);
    expect(result).toMatchObject({ sent: 1, failed: 1, tokensDisabled: 1 });
    const [rahulRow] = await t.core.db.select().from(pushTokens).where(eq(pushTokens.token, rahul));
    expect(rahulRow?.disabledReason).toBe("device_not_registered");

    // At most once, and starting an already-live class notifies nobody again.
    await t.core.classroom.start(await t.as("meera.iyer"), classId, meta());
    expect((await t.core.notifications.dispatch()).notifications).toBe(0);
  });

  it("keeps notifications older than the push window in the inbox only", async () => {
    const ananya = await t.as("ananya.rao");
    await t.core.db.insert(notifications).values({
      userId: ananya.userId,
      category: "system",
      title: "Old news",
      body: "From earlier today",
      createdAt: new Date(clock.getTime() - 2 * 60 * MIN),
    });
    push.sent.length = 0;
    await t.core.notifications.dispatch();
    expect(push.sent).toHaveLength(0);
    const inbox = await t.core.notifications.list(ananya, {});
    expect(inbox.data.map((n) => n.title)).toContain("Old news");
  });

  it("doesn't retry a failed send (the inbox keeps it)", async () => {
    const ananya = await t.as("ananya.rao");
    await t.core.db.insert(notifications).values({
      userId: ananya.userId,
      category: "system",
      title: "Lost push",
      body: "Delivery failed",
    });
    push.failNextSend();
    const failed = await t.core.notifications.dispatch();
    expect(failed.failed).toBeGreaterThan(0);
    push.sent.length = 0;
    await t.core.notifications.dispatch();
    expect(push.sent).toHaveLength(0);
  });

  it("does nothing without a push provider", async () => {
    const plain = await createTestCore();
    expect(await plain.notifications.dispatch()).toEqual({
      notifications: 0,
      sent: 0,
      failed: 0,
      tokensDisabled: 0,
    });
  });
});

describe("inbox", () => {
  it("lists the caller's own notifications with in-app paths and marks them read", async () => {
    const ananya = await t.as("ananya.rao");
    const rahul = await t.as("rahul.verma");
    const inbox = await t.core.notifications.list(ananya, { limit: 100 });
    expect(inbox.unreadCount).toBeGreaterThan(0);
    expect(inbox.data.some((n) => n.path?.startsWith("/classes/"))).toBe(true);

    const others = await t.core.notifications.markRead(rahul, {
      ids: inbox.data.map((n) => n.id),
    });
    expect(others.updated).toBe(0);

    const all = await t.core.notifications.markRead(ananya, { all: true });
    expect(all.unreadCount).toBe(0);
    expect((await t.core.notifications.list(ananya, { unread: "true" })).data).toHaveLength(0);
  });

  it("builds paths only from valid ids", () => {
    expect(notificationPath("class", { classSessionId: "../../evil" })).toBeNull();
    expect(notificationPath("billing", {})).toBe("/membership");
    const id = "11111111-1111-4111-8111-111111111111";
    expect(notificationPath("batch", { batchId: id, announcementId: id })).toBe(`/groups/${id}`);
    expect(notificationPath("batch", { batchId: id })).toBe(`/batches/${id}`);
  });
});

describe("attendance history", () => {
  it("returns only the caller's records, newest first, with a summary and pages", async () => {
    const { actor } = await createSignedInUser(t.core, "attendance.history@example.com");
    const other = await t.as("ananya.rao");
    const statuses = ["present", "partial", "excused", "absent"] as const;
    for (const [i, status] of statuses.entries()) {
      const classId = await newClass(-(i + 1) * 24 * 60);
      await t.core.db.insert(attendanceRecords).values({
        classSessionId: classId,
        studentId: actor.userId,
        status,
        connectedSeconds: status === "present" ? 3000 : status === "partial" ? 900 : 0,
      });
      if (i === 0) {
        await t.core.db
          .insert(attendanceRecords)
          .values({ classSessionId: classId, studentId: other.userId, status: "present" });
      }
    }

    const first = await t.core.classroom.myAttendance(actor, { limit: 3 });
    expect(first.data.map((r) => r.status)).toEqual(["present", "partial", "excused"]);
    expect(first.data[0]).toMatchObject({
      batch: { id: morning, name: "Morning Hatha Flow" },
      scheduledSeconds: 3600,
      connectedSeconds: 3000,
    });
    expect(first.summary).toEqual({
      total: 4,
      present: 1,
      partial: 1,
      absent: 1,
      excused: 1,
      rate: 0.5,
    });
    const second = await t.core.classroom.myAttendance(actor, {
      limit: 3,
      cursor: first.page.nextCursor!,
    });
    expect(second.data.map((r) => r.status)).toEqual(["absent"]);
    expect(second.page.nextCursor).toBeNull();

    const elsewhere = await t.core.classroom.myAttendance(actor, {
      batchId: "11111111-1111-4111-8111-111111111111",
    });
    expect(elsewhere.summary.total).toBe(0);
    expect(elsewhere.summary.rate).toBeNull();
  });
});
