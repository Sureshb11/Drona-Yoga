import { auditLogs, batchMessages, batches, notifications, users } from "@repo/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { isAppError } from "../errors";
import { seedEmail } from "../seed/development";
import { createSeededTestCore, meta } from "../testing/harness";

// Group communication with the development seed. Subscriptions:
// Ananya, Rahul, Kavya, Sneha: active. Vikram: expired. Imran: none.
// Morning: Meera + Ananya, Rahul, Kavya, Vikram. Evening: Arjun + Kavya, Vikram, Sneha, Imran.

type Seeded = Awaited<ReturnType<typeof createSeededTestCore>>;
let t: Seeded;
let morning: string;
let evening: string;

const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);
const PDF = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n");
const EXE = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00]);

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (isAppError(error)) return error.code;
    throw error;
  }
}

async function userId(local: string) {
  const [row] = await t.core.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seedEmail(local)));
  return row!.id;
}

async function batchId(slug: string) {
  const [row] = await t.core.db
    .select({ id: batches.id })
    .from(batches)
    .where(eq(batches.slug, slug));
  return row!.id;
}

const post = async (local: string, batch: string, body: string, extra: object = {}) =>
  t.core.groups.post(await t.as(local), batch, { body, ...extra }, meta());

beforeAll(async () => {
  t = await createSeededTestCore();
  morning = await batchId("morning-hatha-flow");
  evening = await batchId("evening-vinyasa");
}, 60_000);

describe("who can open a group", () => {
  it("lists each member's groups, locking them for students without a subscription", async () => {
    const groups = async (local: string) =>
      (await t.core.groups.list(await t.as(local))).map((g) => [g.name, g.access]).sort();
    expect(await groups("ananya.rao")).toEqual([["Morning Hatha Flow", "granted"]]);
    expect(await groups("meera.iyer")).toEqual([["Morning Hatha Flow", "granted"]]);
    expect(await groups("vikram.shah")).toEqual([
      ["Evening Vinyasa", "subscription_required"],
      ["Morning Hatha Flow", "subscription_required"],
    ]);
    expect(await groups("imran.khan")).toEqual([["Evening Vinyasa", "subscription_required"]]);
    expect((await groups("admin")).length).toBe(2);
    const locked = (await t.core.groups.list(await t.as("vikram.shah")))[0]!;
    expect(locked.lastMessage).toBeNull();
  });

  it("refuses messages to enrolled students without an active subscription", async () => {
    for (const local of ["vikram.shah", "imran.khan"]) {
      const actor = await t.as(local);
      expect(await code(t.core.groups.messages(actor, evening, { limit: 20 }))).toBe(
        "SUBSCRIPTION_REQUIRED",
      );
      expect(await code(t.core.groups.post(actor, evening, { body: "hi" }, meta()))).toBe(
        "SUBSCRIPTION_REQUIRED",
      );
      expect(await code(t.core.groups.detail(actor, evening))).toBe("SUBSCRIPTION_REQUIRED");
    }
  });

  it("hides groups from non-members, including instructors of other batches", async () => {
    expect(
      await code(t.core.groups.messages(await t.as("ananya.rao"), evening, { limit: 5 })),
    ).toBe("NOT_FOUND");
    expect(
      await code(t.core.groups.messages(await t.as("arjun.menon"), morning, { limit: 5 })),
    ).toBe("NOT_FOUND");
    expect(
      await code(t.core.groups.post(await t.as("sneha.patil"), morning, { body: "x" }, meta())),
    ).toBe("NOT_FOUND");
  });

  it("lets admins read and post in any group", async () => {
    const detail = await t.core.groups.detail(await t.as("admin"), evening);
    expect(detail.viewer).toMatchObject({ role: "admin", canPost: true, canModerate: true });
    const message = await post("admin", evening, "Welcome from the studio team.");
    expect(message.author.role).toBe("admin");
  });
});

describe("messaging", () => {
  it("persists messages with authors, timestamps and replies", async () => {
    const first = await post("meera.iyer", morning, "Tomorrow we focus on hip openers.");
    const reply = await post("ananya.rao", morning, "Should we bring blocks?", {
      replyToId: first.id,
    });
    expect(reply.replyTo).toMatchObject({ id: first.id, authorName: "Meera Iyer" });
    expect(reply.author).toMatchObject({ name: "Ananya Rao", role: "student" });
    expect(Date.parse(reply.createdAt)).toBeGreaterThan(0);

    // Persistent: read straight from the database, and through another member's history.
    const [stored] = await t.core.db
      .select()
      .from(batchMessages)
      .where(eq(batchMessages.id, reply.id));
    expect(stored!.body).toBe("Should we bring blocks?");
    const history = await t.core.groups.messages(await t.as("kavya.nair"), morning, { limit: 10 });
    expect(history.data[0]!.id).toBe(reply.id);
    expect(history.data[0]!.mine).toBe(false);
  });

  it("pages through history newest first", async () => {
    for (let i = 0; i < 5; i++) await post("rahul.verma", morning, `Page test ${i}`);
    const actor = await t.as("rahul.verma");
    const first = await t.core.groups.messages(actor, morning, { limit: 3 });
    const second = await t.core.groups.messages(actor, morning, {
      limit: 3,
      cursor: first.page.nextCursor!,
    });
    expect(first.data.map((m) => m.body)).toEqual(["Page test 4", "Page test 3", "Page test 2"]);
    expect(second.data[0]!.body).toBe("Page test 1");
  });

  it("tracks unread messages per member", async () => {
    const kavya = await t.as("kavya.nair");
    await t.core.groups.markRead(kavya, morning, {});
    const before = (await t.core.groups.list(kavya)).find((g) => g.batchId === morning)!;
    expect(before.unreadCount).toBe(0);
    await post("meera.iyer", morning, "Unread test one");
    await post("ananya.rao", morning, "Unread test two");
    const after = (await t.core.groups.list(kavya)).find((g) => g.batchId === morning)!;
    expect(after.unreadCount).toBe(2);
    expect(after.lastMessage?.preview).toBe("Unread test two");
    // Posting marks the group read up to your own message, so Ananya has nothing unread.
    const ananya = (await t.core.groups.list(await t.as("ananya.rao"))).find(
      (g) => g.batchId === morning,
    )!;
    expect(ananya.unreadCount).toBe(0);
    await t.core.groups.markRead(kavya, morning, {});
    expect((await t.core.groups.list(kavya)).find((g) => g.batchId === morning)!.unreadCount).toBe(
      0,
    );
  });

  it("rate-limits posting", async () => {
    // Fixed one-minute windows: pin the clock mid-minute so the posts never straddle a boundary.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-02T10:00:20Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const group = await t.core.batches.create(
      await t.as("admin"),
      { name: "Rate Limit Room", capacity: 5, status: "active" },
      meta(),
    );
    const admin = await t.as("admin");
    let last = "OK";
    for (let i = 0; i < 31; i++) {
      last = await code(t.core.groups.post(admin, group.id, { body: `m${i}` }, meta()));
    }
    expect(last).toBe("RATE_LIMITED");
  });
});

describe("realtime updates", () => {
  it("returns immediately without waiting when nothing changed", async () => {
    const actor = await t.as("sneha.patil");
    const detail = await t.core.groups.detail(actor, evening);
    const started = Date.now();
    const updates = await t.core.groups.updates(actor, evening, {
      since: detail.serverTime,
      wait: false,
    });
    expect(Date.now() - started).toBeLessThan(1_000);
    expect(updates.serverTime).toBe(detail.serverTime);
  });

  it("wakes a waiting member when someone posts (long polling)", async () => {
    const sneha = await t.as("sneha.patil");
    const detail = await t.core.groups.detail(sneha, evening);
    const waiting = t.core.groups.updates(sneha, evening, { since: detail.serverTime, wait: true });
    await new Promise((resolve) => setTimeout(resolve, 200));
    const sent = await post("arjun.menon", evening, "Class starts in 10 minutes!");
    const updates = await waiting;
    expect(updates.messages.map((m) => m.id)).toContain(sent.id);
    expect(Date.parse(updates.serverTime)).toBeGreaterThan(Date.parse(detail.serverTime));

    // The next poll from the new serverTime has nothing new and times out empty-handed.
    const next = await t.core.groups.updates(sneha, evening, {
      since: updates.serverTime,
      wait: false,
    });
    expect(next.serverTime).toBe(updates.serverTime);
  });

  it("delivers deletions through the feed", async () => {
    const sneha = await t.as("sneha.patil");
    const message = await post("sneha.patil", evening, "Oops, wrong group");
    const detail = await t.core.groups.detail(sneha, evening);
    await t.core.groups.remove(sneha, evening, message.id, meta());
    const updates = await t.core.groups.updates(sneha, evening, {
      since: detail.serverTime,
      wait: false,
    });
    const tombstone = updates.messages.find((m) => m.id === message.id)!;
    expect(tombstone).toMatchObject({ deleted: true, body: null, deletedByModerator: false });
  });
});

describe("moderation and admin controls", () => {
  it("lets members delete only their own messages, and moderators delete any", async () => {
    const message = await post("ananya.rao", morning, "Message to moderate");
    expect(
      await code(t.core.groups.remove(await t.as("rahul.verma"), morning, message.id, meta())),
    ).toBe("FORBIDDEN");
    const removed = await t.core.groups.remove(
      await t.as("meera.iyer"),
      morning,
      message.id,
      meta(),
    );
    expect(removed).toMatchObject({ deleted: true, body: null, deletedByModerator: true });
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "group.message_deleted"), eq(auditLogs.entityId, morning)));
    expect(audit).toBeDefined();
  });

  it("stops posting while a member is muted, and only admins mute instructors", async () => {
    const rahul = await userId("rahul.verma");
    const meera = await t.as("meera.iyer");
    expect(
      await code(
        t.core.groups.mute(
          await t.as("ananya.rao"),
          morning,
          rahul,
          { minutes: 60, reason: "spam" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
    const muted = await t.core.groups.mute(
      meera,
      morning,
      rahul,
      { minutes: 60, reason: "Off-topic posts" },
      meta(),
    );
    expect(muted.mutedUntil).not.toBeNull();
    const rahulActor = await t.as("rahul.verma");
    expect(await code(t.core.groups.post(rahulActor, morning, { body: "hello?" }, meta()))).toBe(
      "FORBIDDEN",
    );
    const detail = await t.core.groups.detail(rahulActor, morning);
    expect(detail.viewer.canPost).toBe(false);
    expect(detail.viewer.postingBlockedReason).toMatch(/muted/);
    // Reading still works while muted.
    expect((await t.core.groups.messages(rahulActor, morning, { limit: 1 })).data).toHaveLength(1);
    await t.core.groups.mute(meera, morning, rahul, null, meta());
    expect(
      await code(t.core.groups.post(rahulActor, morning, { body: "back again" }, meta())),
    ).toBe("OK");

    const meeraId = await userId("meera.iyer");
    const admin = await t.as("admin");
    expect(
      await code(
        t.core.groups.mute(admin, morning, meeraId, { minutes: 10, reason: "Test mute" }, meta()),
      ),
    ).toBe("OK");
    await t.core.groups.mute(admin, morning, meeraId, null, meta());
  });

  it("switches a group to instructors-only posting", async () => {
    await t.core.batches.update(
      await t.as("arjun.menon"),
      evening,
      { postingMode: "instructors" },
      meta(),
    );
    expect(await code(post("kavya.nair", evening, "Can I still post?"))).toBe("FORBIDDEN");
    expect(await code(post("arjun.menon", evening, "Announcement mode is on."))).toBe("OK");
    await t.core.batches.update(await t.as("admin"), evening, { postingMode: "everyone" }, meta());
    expect(await code(post("kavya.nair", evening, "Thanks!"))).toBe("OK");
  });

  it("publishes announcements from staff only, pinned and notified", async () => {
    expect(
      await code(
        t.core.groups.announce(
          await t.as("ananya.rao"),
          morning,
          { title: "Hi", body: "x" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
    const announcement = await t.core.groups.announce(
      await t.as("meera.iyer"),
      morning,
      { title: "Studio closed on Friday", body: "No class this Friday. See you Monday!" },
      meta(),
    );
    expect(announcement.pinned).toBe(true);
    const detail = await t.core.groups.detail(await t.as("kavya.nair"), morning);
    expect(detail.announcements[0]!.id).toBe(announcement.id);
    const notified = await t.core.db
      .select()
      .from(notifications)
      .where(eq(notifications.title, "Morning Hatha Flow: Studio closed on Friday"));
    expect(notified.length).toBe(4); // the four active students, not the author
    const unpinned = await t.core.groups.updateAnnouncement(
      await t.as("meera.iyer"),
      morning,
      announcement.id,
      { pinned: false },
      meta(),
    );
    expect(unpinned.pinned).toBe(false);
  });
});

describe("attachments", () => {
  it("shares an image without a caption and serves it to members only", async () => {
    const ananya = await t.as("ananya.rao");
    const file = await t.core.groups.upload(
      ananya,
      morning,
      { name: "pose.png", bytes: PNG },
      meta(),
    );
    expect(file).toMatchObject({ kind: "image", mimeType: "image/png", fileName: "pose.png" });
    const message = await t.core.groups.post(ananya, morning, { attachmentIds: [file.id] }, meta());
    expect(message.body).toBe("");
    expect(message.attachments.map((a) => a.id)).toEqual([file.id]);
    const preview = (await t.core.groups.list(await t.as("kavya.nair"))).find(
      (g) => g.batchId === morning,
    )!.lastMessage!.preview;
    expect(preview).toBe("Photo");

    const download = await t.core.groups.download(await t.as("kavya.nair"), file.id);
    expect(download.bytes).toEqual(PNG);
    expect(await code(t.core.groups.download(await t.as("vikram.shah"), file.id))).toBe(
      "SUBSCRIPTION_REQUIRED",
    );
    expect(await code(t.core.groups.download(await t.as("sneha.patil"), file.id))).toBe(
      "NOT_FOUND",
    );
    // A sent attachment can't be attached again.
    expect(
      await code(t.core.groups.post(ananya, morning, { attachmentIds: [file.id] }, meta())),
    ).toBe("VALIDATION_FAILED");
  });

  it("detects types from content and enforces the allow-list and size limit", async () => {
    const ananya = await t.as("ananya.rao");
    const pdf = await t.core.groups.upload(
      ananya,
      morning,
      { name: "sequence.pdf", bytes: PDF },
      meta(),
    );
    expect(pdf).toMatchObject({ kind: "document", mimeType: "application/pdf" });
    expect(
      await code(t.core.groups.upload(ananya, morning, { name: "notes.pdf", bytes: EXE }, meta())),
    ).toBe("VALIDATION_FAILED");
    expect(
      await code(
        t.core.groups.upload(
          ananya,
          morning,
          { name: "big.png", bytes: new Uint8Array(4 * 1024 * 1024 + 1).fill(0x89) },
          meta(),
        ),
      ),
    ).toBe("VALIDATION_FAILED");
    const message = await t.core.groups.post(ananya, morning, { attachmentIds: [pdf.id] }, meta());
    const [stored] = await t.core.db
      .select()
      .from(batchMessages)
      .where(eq(batchMessages.id, message.id));
    expect(stored!.body).toBe("sequence.pdf");
  });

  it("keeps an unsent upload private to its uploader", async () => {
    const file = await t.core.groups.upload(
      await t.as("ananya.rao"),
      morning,
      { name: "draft.png", bytes: PNG },
      meta(),
    );
    expect(await code(t.core.groups.download(await t.as("kavya.nair"), file.id))).toBe("NOT_FOUND");
    expect(
      await code(
        t.core.groups.post(await t.as("kavya.nair"), morning, { attachmentIds: [file.id] }, meta()),
      ),
    ).toBe("VALIDATION_FAILED");
  });

  it("hides attachments of deleted messages", async () => {
    const ananya = await t.as("ananya.rao");
    const file = await t.core.groups.upload(ananya, morning, { name: "x.png", bytes: PNG }, meta());
    const message = await t.core.groups.post(
      ananya,
      morning,
      { body: "pic", attachmentIds: [file.id] },
      meta(),
    );
    await t.core.groups.remove(ananya, morning, message.id, meta());
    expect(await code(t.core.groups.download(await t.as("kavya.nair"), file.id))).toBe("NOT_FOUND");
  });
});

describe("archived batches", () => {
  it("makes the group read-only", async () => {
    const admin = await t.as("admin");
    const batch = await t.core.batches.create(
      admin,
      { name: "Old Batch", capacity: 5, status: "active" },
      meta(),
    );
    await post("admin", batch.id, "Last message before archiving");
    await t.core.batches.update(admin, batch.id, { status: "archived" }, meta());
    expect(await code(post("admin", batch.id, "After archiving"))).toBe("FORBIDDEN");
    const history = await t.core.groups.messages(admin, batch.id, { limit: 5 });
    expect(history.data[0]!.body).toBe("Last message before archiving");
  });
});
