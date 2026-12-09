import { createHash } from "node:crypto";
import {
  attendanceRecords,
  auditLogs,
  batches,
  classAttendanceSegments,
  classSessions,
  users,
} from "@repo/db";
import { and, eq } from "drizzle-orm";
import { AccessToken, TokenVerifier } from "livekit-server-sdk";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { isAppError } from "../errors";
import { seedEmail } from "../seed/development";
import { entitlementsFor } from "../services/entitlements";
import { createFakeLiveKitGateway, type FakeLiveKit } from "../testing/fake-livekit";
import { createSeededTestCore, createTestCore, meta } from "../testing/harness";
import { createLiveKitCredentials, type LiveKitConfig } from "./livekit";
import type { PublishGrants } from "./permissions";

// The classroom engine against a migrated database with the development seed and an in-memory
// LiveKit gateway. Tokens and webhook signatures go through the real livekit-server-sdk.
// Morning Hatha Flow (Meera): Ananya (base), Rahul (Interactive), Kavya (Premium), Vikram (none).
// Evening Vinyasa (Arjun): Kavya, Vikram, Sneha (Interactive), Imran (none).

const CONFIG: LiveKitConfig = {
  url: "wss://example.livekit.cloud",
  apiKey: "APItestkey",
  apiSecret: "test-livekit-secret-that-is-long-enough-000",
  recording: {
    endpoint: "https://r2.example.com",
    bucket: "recordings",
    region: "auto",
    accessKeyId: "test",
    secretAccessKey: "test",
  },
};
const MIN = 60_000;

type Seeded = Awaited<ReturnType<typeof createSeededTestCore>>;
let t: Seeded;
let lk: FakeLiveKit;
let clock: Date;
let morning: string;
let classId: string;

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (isAppError(error)) {
      const reason = (error.details as { reason?: string } | undefined)?.reason;
      return reason ? `${error.code}:${reason}` : error.code;
    }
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

async function claims(token: string) {
  return new TokenVerifier(CONFIG.apiKey, CONFIG.apiSecret).verify(token);
}

/** A fresh class for the morning batch starting `inMinutes` from the test clock (60 minutes). */
async function newClass(mode: "regular" | "interactive" | "premium", inMinutes = 10) {
  const [instructor] = await t.core.db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, seedEmail("meera.iyer")));
  const startsAt = new Date(clock.getTime() + inMinutes * MIN);
  const [row] = await t.core.db
    .insert(classSessions)
    .values({
      batchId: morning,
      instructorId: instructor!.id,
      title: `Test ${mode}`,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * MIN),
      mode,
    })
    .returning({ id: classSessions.id });
  return row!.id;
}

async function roomOf(id: string) {
  const [row] = await t.core.db.select().from(classSessions).where(eq(classSessions.id, id));
  return row!;
}

/** Joins through the API and connects the fake client with the token's grants. */
async function joinAndConnect(local: string, id: string, tracks: ("camera" | "microphone")[] = []) {
  const actor = await t.as(local);
  const join = await t.core.classroom.join(actor, id, meta());
  const video = (await claims(join.token)).video!;
  const grants: PublishGrants = {
    canSubscribe: true,
    canPublish: !!video.canPublish,
    canPublishData: !!video.canPublishData,
    // Signed tokens carry sources as lowercase names ("camera", "microphone", …).
    canPublishSources: (video.canPublishSources ?? []).map((s) =>
      String(s).toLowerCase(),
    ) as PublishGrants["canPublishSources"],
    hidden: !!video.hidden,
  };
  lk.connect((await roomOf(id)).roomName!, {
    identity: actor.userId,
    name: actor.name,
    role: join.permissions.role,
    grants,
    tracks,
  });
  return join;
}

async function signedWebhook(payload: object) {
  const body = JSON.stringify(payload);
  const token = new AccessToken(CONFIG.apiKey, CONFIG.apiSecret);
  token.sha256 = createHash("sha256").update(body).digest("base64");
  return { body, authorization: await token.toJwt() };
}

let eventSeq = 0;
async function webhook(payload: Record<string, unknown>) {
  const { body, authorization } = await signedWebhook({ id: `EV_${++eventSeq}`, ...payload });
  const event = await createLiveKitCredentials(CONFIG).verifyWebhook(body, authorization);
  return t.core.classroom.handleWebhook(event);
}

const secs = (d: Date) => String(Math.floor(d.getTime() / 1000));

beforeAll(async () => {
  clock = new Date();
  const fake = createFakeLiveKitGateway();
  t = await createSeededTestCore({
    livekit: { config: CONFIG, gateway: fake.gateway },
    now: () => clock,
  });
  lk = fake;
  const [row] = await t.core.db
    .select({ id: batches.id })
    .from(batches)
    .where(eq(batches.slug, "morning-hatha-flow"));
  morning = row!.id;
}, 60_000);

beforeEach(() => {
  clock = new Date();
});

describe("entitlements", () => {
  it("combines plan and add-on entitlements from the database", async () => {
    const keys = async (local: string) =>
      [...(await entitlementsFor(t.core.db, await userId(local)))].sort();
    expect(await keys("ananya.rao")).toEqual(["live.base"]);
    expect(await keys("rahul.verma")).toEqual(["classroom.interactive", "live.base"]);
    expect(await keys("kavya.nair")).toEqual(
      expect.arrayContaining(["classroom.interactive", "classroom.premium", "live.base"]),
    );
    expect(await keys("vikram.shah")).toEqual([]);
  });
});

describe("join validation order", () => {
  beforeAll(async () => {
    classId = await newClass("regular");
  });

  it("checks the subscription before anything about the class", async () => {
    // Vikram is enrolled but has no membership; Imran isn't in this batch and has none either.
    expect(await code(t.core.classroom.join(await t.as("vikram.shah"), classId, meta()))).toBe(
      "SUBSCRIPTION_REQUIRED:SUBSCRIPTION_REQUIRED",
    );
    expect(await code(t.core.classroom.join(await t.as("imran.khan"), classId, meta()))).toBe(
      "SUBSCRIPTION_REQUIRED:SUBSCRIPTION_REQUIRED",
    );
  });

  it("hides classes of other batches", async () => {
    expect(await code(t.core.classroom.join(await t.as("sneha.patil"), classId, meta()))).toBe(
      "NOT_FOUND",
    );
    expect(await code(t.core.classroom.get(await t.as("arjun.menon"), classId))).toBe("NOT_FOUND");
    expect(await code(t.core.classroom.start(await t.as("arjun.menon"), classId, meta()))).toBe(
      "NOT_FOUND",
    );
  });

  it("refuses before the host starts, and before the join window", async () => {
    expect(await code(t.core.classroom.join(await t.as("ananya.rao"), classId, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION:NOT_STARTED",
    );
    const later = await newClass("regular", 120);
    expect(await code(t.core.classroom.join(await t.as("ananya.rao"), later, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION:TOO_EARLY",
    );
    expect(await code(t.core.classroom.start(await t.as("meera.iyer"), later, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION:TOO_EARLY",
    );
  });

  it("lets only hosts start a class", async () => {
    expect(await code(t.core.classroom.start(await t.as("ananya.rao"), classId, meta()))).toBe(
      "FORBIDDEN",
    );
    const detail = await t.core.classroom.start(await t.as("meera.iyer"), classId, meta());
    expect(detail.status).toBe("live");
    const room = (await roomOf(classId)).roomName!;
    expect(room).toMatch(/^class-[0-9a-f-]{36}$/);
    expect(lk.rooms.get(room)?.maxParticipants).toBeGreaterThan(0);
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "class.start"), eq(auditLogs.entityId, classId)));
    expect(audit).toBeDefined();
  });
});

describe("tokens", () => {
  it("mints a short-lived, single-room token with only the allowed grants (Regular student)", async () => {
    const join = await t.core.classroom.join(await t.as("ananya.rao"), classId, meta());
    const c = await claims(join.token);
    expect(c.sub).toBe(await userId("ananya.rao"));
    expect(c.video?.room).toBe((await roomOf(classId)).roomName);
    expect(c.video?.roomJoin).toBe(true);
    expect(c.video?.canPublish).toBe(false);
    expect(c.video?.canPublishSources ?? []).toEqual([]);
    expect(c.video?.canSubscribe).toBe(true);
    expect(c.video?.roomAdmin).toBe(false);
    expect(c.video?.roomRecord).toBe(false);
    expect(c.video?.canUpdateOwnMetadata).toBe(false);
    expect(c.attributes).toEqual({ role: "student" });
    expect(c.exp! - c.nbf!).toBe(600);
    expect(join.serverUrl).toBe(CONFIG.url);
    expect(join.token).not.toContain(CONFIG.apiSecret);
  });

  it("gives hosts every source but never room admin", async () => {
    const join = await t.core.classroom.join(await t.as("meera.iyer"), classId, meta());
    const c = await claims(join.token);
    expect(c.video?.canPublishSources?.length).toBe(4);
    expect(c.video?.roomAdmin).toBe(false);
    expect(join.permissions.canModerate).toBe(true);
  });

  it("applies the mode and add-ons: Interactive", async () => {
    const id = await newClass("interactive", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    const ananya = await t.core.classroom.join(await t.as("ananya.rao"), id, meta());
    expect(ananya.limitedBy).toBe("ADDON_REQUIRED");
    expect((await claims(ananya.token)).video?.canPublish).toBe(false);
    const rahul = await t.core.classroom.join(await t.as("rahul.verma"), id, meta());
    expect(rahul.limitedBy).toBeNull();
    expect((await claims(rahul.token)).video?.canPublishSources?.length).toBe(2);
  });

  it("applies the mode and add-ons: Premium", async () => {
    const id = await newClass("premium", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    expect(await code(t.core.classroom.join(await t.as("rahul.verma"), id, meta()))).toBe(
      "ADDON_REQUIRED:ADDON_REQUIRED",
    );
    expect(await code(t.core.classroom.join(await t.as("ananya.rao"), id, meta()))).toBe(
      "ADDON_REQUIRED:ADDON_REQUIRED",
    );
    const kavya = await t.core.classroom.join(await t.as("kavya.nair"), id, meta());
    expect(kavya.permissions.maxVideoQuality).toBe("1080p");
    expect(kavya.permissions.canScreenShare).toBe(false);
  });

  it("answers SERVICE_UNAVAILABLE without LiveKit", async () => {
    const bare = await createTestCore();
    expect(await code(bare.classroom.join(await t.as("ananya.rao"), classId, meta()))).toBe(
      "SERVICE_UNAVAILABLE",
    );
  });
});

describe("host controls", () => {
  let id: string;
  beforeAll(async () => {
    clock = new Date();
    id = await newClass("premium", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    await joinAndConnect("meera.iyer", id, ["camera", "microphone"]);
    await joinAndConnect("kavya.nair", id, ["camera", "microphone"]);
  });

  it("grants and revokes devices on the live connection, and keeps it across rejoins", async () => {
    const kavya = await userId("kavya.nair");
    const room = (await roomOf(id)).roomName!;
    await t.core.classroom.participantAction(
      await t.as("meera.iyer"),
      id,
      kavya,
      { action: "set_devices", microphone: false, screenShare: true },
      meta(),
    );
    const live = lk.rooms.get(room)!.participants.get(kavya)!;
    expect(live.grants?.canPublishSources.sort()).toEqual([
      "camera",
      "screen_share",
      "screen_share_audio",
    ]);
    expect(live.tracks.map((tr) => tr.source)).toEqual(["camera"]);
    const rejoin = await t.core.classroom.join(await t.as("kavya.nair"), id, meta());
    expect(rejoin.permissions.canPublishMicrophone).toBe(false);
    expect(rejoin.permissions.canScreenShare).toBe(true);
    expect(rejoin.limitedBy).toBe("HOST_RESTRICTED");
    await t.core.classroom.participantAction(
      await t.as("meera.iyer"),
      id,
      kavya,
      { action: "set_devices", microphone: true, screenShare: false },
      meta(),
    );
  });

  it("only lets hosts act on participants", async () => {
    expect(
      await code(
        t.core.classroom.participantAction(
          await t.as("kavya.nair"),
          id,
          await userId("ananya.rao"),
          { action: "remove" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
  });

  it("raises and lowers hands through server-set attributes", async () => {
    const kavya = await userId("kavya.nair");
    const room = (await roomOf(id)).roomName!;
    await t.core.classroom.setHand(await t.as("kavya.nair"), id, true);
    expect(lk.rooms.get(room)!.participants.get(kavya)!.attributes.hand).not.toBe("");
    await t.core.classroom.control(
      await t.as("meera.iyer"),
      id,
      { action: "lower_all_hands" },
      meta(),
    );
    expect(lk.rooms.get(room)!.participants.get(kavya)!.attributes.hand).toBe("");
    expect(await code(t.core.classroom.setHand(await t.as("meera.iyer"), id, true))).toBe(
      "FORBIDDEN",
    );
  });

  it("mutes a student's microphone and everyone's (Premium)", async () => {
    // Revoking the microphone above unpublished it; she reconnects with both devices on.
    await joinAndConnect("kavya.nair", id, ["camera", "microphone"]);
    const kavya = await userId("kavya.nair");
    await t.core.classroom.participantAction(
      await t.as("meera.iyer"),
      id,
      kavya,
      { action: "mute", source: "microphone" },
      meta(),
    );
    expect(lk.muted.some((m) => m.identity === kavya)).toBe(true);
    await t.core.classroom.control(await t.as("meera.iyer"), id, { action: "mute_all" }, meta());
  });

  it("locks the room for students but not hosts", async () => {
    await t.core.classroom.control(
      await t.as("meera.iyer"),
      id,
      { action: "lock", locked: true },
      meta(),
    );
    expect(await code(t.core.classroom.join(await t.as("kavya.nair"), id, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION:LOCKED",
    );
    expect(await code(t.core.classroom.join(await t.as("meera.iyer"), id, meta()))).toBe("OK");
    const detail = await t.core.classroom.control(
      await t.as("meera.iyer"),
      id,
      { action: "lock", locked: false },
      meta(),
    );
    expect(detail.locked).toBe(false);
  });

  it("keeps a removed student out until readmitted", async () => {
    const kavya = await userId("kavya.nair");
    await t.core.classroom.participantAction(
      await t.as("meera.iyer"),
      id,
      kavya,
      { action: "remove" },
      meta(),
    );
    expect(lk.removed.some((r) => r.identity === kavya)).toBe(true);
    expect(await code(t.core.classroom.join(await t.as("kavya.nair"), id, meta()))).toBe(
      "FORBIDDEN:REMOVED",
    );
    await t.core.classroom.participantAction(
      await t.as("meera.iyer"),
      id,
      kavya,
      { action: "readmit" },
      meta(),
    );
    expect(await code(t.core.classroom.join(await t.as("kavya.nair"), id, meta()))).toBe("OK");
  });

  it("refuses advanced controls outside Premium", async () => {
    const regular = await newClass("regular", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), regular, meta());
    expect(
      await code(
        t.core.classroom.control(await t.as("meera.iyer"), regular, { action: "mute_all" }, meta()),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(
        t.core.classroom.control(
          await t.as("meera.iyer"),
          regular,
          { action: "spotlight", userId: null },
          meta(),
        ),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });
});

describe("recording", () => {
  let id: string;
  beforeAll(async () => {
    clock = new Date();
    id = await newClass("premium", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    await joinAndConnect("meera.iyer", id, ["camera", "microphone"]);
    await joinAndConnect("kavya.nair", id, ["camera", "microphone"]);
  });

  it("won't start until every student in the room has consented", async () => {
    let details: unknown;
    try {
      await t.core.classroom.recording(await t.as("meera.iyer"), id, { action: "start" }, meta());
    } catch (error) {
      details = isAppError(error) ? error.details : error;
    }
    expect(details).toEqual({
      pendingConsent: [{ userId: await userId("kavya.nair"), name: "Kavya Nair" }],
    });
    await t.core.classroom.setRecordingConsent(
      await t.as("kavya.nair"),
      id,
      { granted: true },
      meta(),
    );
    const recording = await t.core.classroom.recording(
      await t.as("meera.iyer"),
      id,
      { action: "start" },
      meta(),
    );
    expect(recording.status).toBe("starting");
    const [egress] = [...lk.recordings.values()].slice(-1);
    expect(egress!.filepath).toMatch(new RegExp(`^recordings/${morning}/${id}/.+\\.mp4$`));
    expect((await t.core.classroom.get(await t.as("kavya.nair"), id)).recording.active).toBe(true);
  });

  it("refuses a second recording and recording by students", async () => {
    expect(
      await code(
        t.core.classroom.recording(await t.as("meera.iyer"), id, { action: "start" }, meta()),
      ),
    ).toBe("CONFLICT");
    expect(
      await code(
        t.core.classroom.recording(await t.as("kavya.nair"), id, { action: "start" }, meta()),
      ),
    ).toBe("FORBIDDEN");
  });

  it("disconnects a student who withdraws consent; they rejoin hidden and watch-only", async () => {
    const kavya = await userId("kavya.nair");
    await t.core.classroom.setRecordingConsent(
      await t.as("kavya.nair"),
      id,
      { granted: false },
      meta(),
    );
    expect(lk.removed.some((r) => r.identity === kavya)).toBe(true);
    const join = await t.core.classroom.join(await t.as("kavya.nair"), id, meta());
    const c = await claims(join.token);
    expect(c.video?.hidden).toBe(true);
    expect(c.video?.canPublish).toBe(false);
    expect(join.limitedBy).toBe("RECORDING_CONSENT");
  });

  it("tracks the egress through webhooks and stops with the class", async () => {
    const egressId = [...lk.recordings.keys()].slice(-1)[0]!;
    await webhook({
      event: "egress_updated",
      createdAt: secs(clock),
      egressInfo: { egressId, roomName: (await roomOf(id)).roomName, status: "EGRESS_ACTIVE" },
    });
    await t.core.classroom.end(await t.as("meera.iyer"), id, meta());
    expect(lk.recordings.get(egressId)!.stopped).toBe(true);
  });

  it("isn't available in other modes or without storage", async () => {
    const interactive = await newClass("interactive", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), interactive, meta());
    expect(
      await code(
        t.core.classroom.recording(
          await t.as("meera.iyer"),
          interactive,
          { action: "start" },
          meta(),
        ),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(
        t.core.classroom.setRecordingConsent(
          await t.as("rahul.verma"),
          interactive,
          { granted: true },
          meta(),
        ),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });
});

describe("webhooks and attendance", () => {
  it("rejects a delivery with a bad signature", async () => {
    const { body, authorization } = await signedWebhook({ id: "EV_x", event: "room_started" });
    const credentials = createLiveKitCredentials(CONFIG);
    await expect(
      credentials.verifyWebhook(body.replace("room_started", "room_finished"), authorization),
    ).rejects.toThrow(/signature/);
    await expect(credentials.verifyWebhook(body, null)).rejects.toThrow(/signature/);
    const other = createLiveKitCredentials({
      apiKey: CONFIG.apiKey,
      apiSecret: "another-secret-that-is-long-enough-0000",
    });
    await expect(other.verifyWebhook(body, authorization)).rejects.toThrow(/signature/);
  });

  it("records attendance from participant webhooks when the class ends", async () => {
    clock = new Date();
    const id = await newClass("regular", 0);
    const startsAt = (await roomOf(id)).startsAt;
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    const room = (await roomOf(id)).roomName!;
    const at = (min: number) => new Date(startsAt.getTime() + min * MIN);
    const [ananya, rahul, kavya, meera] = await Promise.all([
      userId("ananya.rao"),
      userId("rahul.verma"),
      userId("kavya.nair"),
      userId("meera.iyer"),
    ]);
    const participant = (identity: string, sid: string, joined: Date) => ({
      sid,
      identity,
      joinedAt: secs(joined),
    });
    // Ananya: 0–40 min, with a second overlapping device 10–20. Rahul: 0–20. Kavya: never.
    const events = [
      {
        event: "participant_joined",
        createdAt: secs(at(0)),
        participant: participant(ananya, "PA_a1", at(0)),
      },
      {
        event: "participant_joined",
        createdAt: secs(at(10)),
        participant: participant(ananya, "PA_a2", at(10)),
      },
      {
        event: "participant_joined",
        createdAt: secs(at(0)),
        participant: participant(rahul, "PA_r1", at(0)),
      },
      {
        event: "participant_joined",
        createdAt: secs(at(0)),
        participant: participant(meera, "PA_m1", at(0)),
      },
      {
        event: "participant_left",
        createdAt: secs(at(20)),
        participant: participant(ananya, "PA_a2", at(10)),
      },
      {
        event: "participant_left",
        createdAt: secs(at(20)),
        participant: participant(rahul, "PA_r1", at(0)),
      },
      {
        event: "participant_left",
        createdAt: secs(at(40)),
        participant: participant(ananya, "PA_a1", at(0)),
      },
    ];
    for (const e of events) await webhook({ room: { name: room }, ...e });

    // A redelivered event (same id) is ignored.
    const { body, authorization } = await signedWebhook({
      id: "EV_dupe",
      event: "participant_joined",
      room: { name: room },
      createdAt: secs(at(0)),
      participant: participant(kavya, "PA_k1", at(0)),
    });
    const event = await createLiveKitCredentials(CONFIG).verifyWebhook(body, authorization);
    expect((await t.core.classroom.handleWebhook(event)).handled).toBe(true);
    expect((await t.core.classroom.handleWebhook(event)).handled).toBe(false);
    await webhook({
      event: "participant_left",
      room: { name: room },
      createdAt: secs(at(0)),
      participant: participant(kavya, "PA_k1", at(0)),
    });

    const live = await t.core.classroom.attendance(await t.as("meera.iyer"), id);
    expect(live.final).toBe(false);

    clock = at(60);
    await t.core.classroom.end(await t.as("meera.iyer"), id, meta());
    expect(lk.deleted).toContain(room);
    const report = await t.core.classroom.attendance(await t.as("meera.iyer"), id);
    expect(report.final).toBe(true);
    const status = (name: string) => report.entries.find((e) => e.student.name === name);
    expect(status("Ananya Rao")).toMatchObject({ status: "present", connectedSeconds: 40 * 60 });
    expect(status("Rahul Verma")).toMatchObject({ status: "partial", connectedSeconds: 20 * 60 });
    expect(status("Kavya Nair")?.status).toBe("absent");
    expect(status("Vikram Shah")?.status).toBe("absent");
    expect(report.entries.some((e) => e.student.name === "Meera Iyer")).toBe(false);

    // Corrections are audited and survive a re-run of the finalizer.
    expect(
      await code(
        t.core.classroom.correctAttendance(
          await t.as("ananya.rao"),
          id,
          kavya,
          { status: "excused", reason: "Was unwell" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
    await t.core.classroom.correctAttendance(
      await t.as("meera.iyer"),
      id,
      kavya,
      { status: "excused", reason: "Was unwell" },
      meta(),
    );
    await webhook({ event: "room_finished", room: { name: room }, createdAt: secs(at(61)) });
    const [record] = await t.core.db
      .select()
      .from(attendanceRecords)
      .where(and(eq(attendanceRecords.classSessionId, id), eq(attendanceRecords.studentId, kavya)));
    expect(record?.status).toBe("excused");
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "attendance.correct"), eq(auditLogs.entityId, id)));
    expect(audit?.after).toMatchObject({ status: "excused" });
  });

  it("completes a class when LiveKit closes its room", async () => {
    clock = new Date();
    const id = await newClass("regular", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    const room = (await roomOf(id)).roomName!;
    await webhook({
      event: "participant_joined",
      room: { name: room },
      createdAt: secs(clock),
      participant: { sid: "PA_z1", identity: await userId("ananya.rao"), joinedAt: secs(clock) },
    });
    await webhook({ event: "room_finished", room: { name: room }, createdAt: secs(clock) });
    const session = await roomOf(id);
    expect(session.status).toBe("completed");
    const segments = await t.core.db
      .select()
      .from(classAttendanceSegments)
      .where(eq(classAttendanceSegments.classSessionId, id));
    expect(segments.every((s) => s.leftAt)).toBe(true);
    expect(await code(t.core.classroom.join(await t.as("ananya.rao"), id, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION:ENDED",
    );
  });

  it("ignores events for rooms it didn't create", async () => {
    expect(
      (await webhook({ event: "room_finished", room: { name: "someone-elses-room" } })).handled,
    ).toBe(true);
  });

  it("ends classes left running long after their scheduled end", async () => {
    clock = new Date();
    const id = await newClass("regular", 0);
    await t.core.classroom.start(await t.as("meera.iyer"), id, meta());
    clock = new Date(clock.getTime() + 95 * MIN);
    expect((await t.core.classroom.closeOverdue()).ended).toBeGreaterThanOrEqual(1);
    expect((await roomOf(id)).status).toBe("completed");
  });
});
