import { randomUUID } from "node:crypto";
import type {
  ClassAttendance,
  ClassAttendanceEntry,
  ClassControlRequest,
  ClassDetail,
  ClassJoin,
  ClassListItem,
  ClassRecording,
  ClassroomAccess,
  ClassroomDenial,
  ClassroomRole,
  CorrectAttendanceRequest,
  AttendanceSummary,
  ListClassesQuery,
  ListMyAttendanceQuery,
  MyAttendancePage,
  ParticipantActionRequest,
  RecordingConsent,
  RecordingConsentRequest,
  RecordingRequest,
} from "@repo/contracts";
import {
  attendanceRecords,
  batchMembers,
  batches,
  classAttendanceSegments,
  classParticipantControls,
  classRecordingConsents,
  classRecordings,
  classSessions,
  livekitWebhookEvents,
  users,
  type Database,
  type DbExecutor,
} from "@repo/db";
import { listMyAttendanceQuerySchema } from "@repo/contracts";
import { and, asc, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { requireActor, type Actor, type RequestMeta } from "../auth/context";
import { AppError, isUniqueViolation } from "../errors";
import { forbidden, loadBatchAccess, type BatchAccess, type BatchRow } from "../services/access";
import { queueNotifications } from "../notifications/outbox";
import { recordAudit } from "../services/audit";
import { decodeCursor, encodeCursor } from "../services/pagination";
import { entitlementsFor } from "../services/entitlements";
import { consumeRateLimit, type RateLimitRule } from "../services/rate-limit";
import { ATTENDANCE_THRESHOLD_PERCENT, attendanceStatusFor, connectedSeconds } from "./attendance";
import {
  createLiveKitCredentials,
  type LiveKitConfig,
  type LiveKitEvent,
  type LiveKitGateway,
  type LiveParticipant,
} from "./livekit";
import {
  DEFAULT_CONTROLS,
  hostPermissions,
  publishGrants,
  resolveStudentAccess,
  type ParticipantControls,
} from "./permissions";

/** Students may join from this many minutes before the start; hosts may start from then too. */
export const JOIN_WINDOW_MINUTES = 15;
/** Join tokens must be used within this time. Connected clients are refreshed by LiveKit. */
export const TOKEN_TTL_SECONDS = 10 * 60;
/** A started room that nobody joins closes after this long. */
const EMPTY_TIMEOUT_SECONDS = 15 * 60;
/** A room closes this long after the last participant leaves (absorbs brief network loss). */
const DEPARTURE_TIMEOUT_SECONDS = 5 * 60;
/** The close-overdue job ends classes still live this long after their scheduled end. */
export const OVERRUN_MINUTES = 30;

const RATE = {
  join: { limit: 20, windowSeconds: 60 },
  action: { limit: 120, windowSeconds: 60 },
  hand: { limit: 30, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitRule>;

const MINUTE = 60_000;
const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null | undefined) => (d ? d.toISOString() : null);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type SessionRow = typeof classSessions.$inferSelect;
type RecordingRow = typeof classRecordings.$inferSelect;

export interface ClassroomDeps {
  db: Database;
  /** LiveKit Cloud. Without it the classroom answers SERVICE_UNAVAILABLE. */
  livekit?: { config: LiveKitConfig; gateway: LiveKitGateway } | null;
  now?: () => Date;
}

const DENIAL_MESSAGES: Record<ClassroomDenial, string> = {
  SUBSCRIPTION_REQUIRED: "An active membership is needed to join live classes.",
  NOT_ENROLLED: "You're no longer enrolled in this batch.",
  ADDON_REQUIRED: "This class needs the Premium add-on.",
  TOO_EARLY: "This class opens 15 minutes before it starts.",
  NOT_STARTED: "The instructor hasn't started this class yet.",
  ENDED: "This class has ended.",
  CANCELLED: "This class was cancelled.",
  LOCKED: "The instructor has locked this class. Ask them to unlock it.",
  REMOVED: "An instructor removed you from this class.",
};

function denial(reason: ClassroomDenial): AppError {
  const message = DENIAL_MESSAGES[reason];
  switch (reason) {
    case "SUBSCRIPTION_REQUIRED":
    case "ADDON_REQUIRED":
    case "NOT_ENROLLED":
      return new AppError(reason, message, { details: { reason } });
    case "REMOVED":
      return new AppError("FORBIDDEN", message, { details: { reason } });
    default:
      return new AppError("BUSINESS_RULE_VIOLATION", message, { details: { reason } });
  }
}

const deny = (reason: ClassroomDenial): ClassroomAccess => ({
  allowed: false,
  reason,
  message: DENIAL_MESSAGES[reason],
});

/** The class and how the caller relates to it. */
interface ClassContext {
  actor: Actor;
  session: SessionRow;
  batch: BatchRow;
  access: BatchAccess;
  role: ClassroomRole;
}

interface Evaluation {
  access: ClassroomAccess;
  controls: ParticipantControls & { removedAt: Date | null };
  consent: RecordingConsent | null;
  recording: RecordingRow | null;
  canStart: boolean;
  canEnd: boolean;
  /** Join hidden: a student watching a recorded class without consent. */
  hidden: boolean;
}

export function createClassroomService(deps: ClassroomDeps) {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());
  const credentials = deps.livekit ? createLiveKitCredentials(deps.livekit.config) : null;
  const recordingAvailable = !!deps.livekit?.config.recording;

  function live() {
    if (!deps.livekit || !credentials) {
      throw new AppError(
        "SERVICE_UNAVAILABLE",
        "Live classes aren't available right now. Please try again later.",
      );
    }
    return { gateway: deps.livekit.gateway, config: deps.livekit.config, credentials };
  }

  const joinOpensAt = (s: SessionRow) =>
    new Date(s.startsAt.getTime() - JOIN_WINDOW_MINUTES * MINUTE);

  async function loadContext(
    actorOrNull: Actor | null,
    classId: string,
    exec: DbExecutor = db,
    options: { lock?: boolean } = {},
  ): Promise<ClassContext> {
    const actor = requireActor(actorOrNull);
    const query = exec.select().from(classSessions).where(eq(classSessions.id, classId));
    const [session] = options.lock ? await query.for("update") : await query;
    if (!session) throw new AppError("NOT_FOUND", "Class not found.");
    let access: BatchAccess;
    try {
      access = await loadBatchAccess(exec, actor, session.batchId);
    } catch (error) {
      // A former student of the batch learns why; anyone else can't tell the class exists.
      if (actor.role === "student" && (await wasMember(exec, session.batchId, actor.userId))) {
        throw denial("NOT_ENROLLED");
      }
      if (error instanceof AppError && error.code === "NOT_FOUND") {
        throw new AppError("NOT_FOUND", "Class not found.");
      }
      throw error;
    }
    const role: ClassroomRole = access.isStaff ? "host" : "student";
    if (role === "host" && !actor.permissions.has("classes.manage_assigned")) throw forbidden();
    if (role === "student" && !actor.permissions.has("classes.join")) throw forbidden();
    return { actor, session, batch: access.batch, access, role };
  }

  async function wasMember(exec: DbExecutor, batchId: string, userId: string) {
    const [row] = await exec
      .select({ id: batchMembers.id })
      .from(batchMembers)
      .where(
        and(
          eq(batchMembers.batchId, batchId),
          eq(batchMembers.userId, userId),
          eq(batchMembers.memberRole, "student"),
        ),
      )
      .limit(1);
    return !!row;
  }

  async function activeRecording(exec: DbExecutor, sessionId: string) {
    const [row] = await exec
      .select()
      .from(classRecordings)
      .where(
        and(
          eq(classRecordings.classSessionId, sessionId),
          inArray(classRecordings.status, ["starting", "active", "stopping"]),
        ),
      );
    return row ?? null;
  }

  async function controlsFor(exec: DbExecutor, sessionId: string, userId: string) {
    const [row] = await exec
      .select()
      .from(classParticipantControls)
      .where(
        and(
          eq(classParticipantControls.classSessionId, sessionId),
          eq(classParticipantControls.userId, userId),
        ),
      );
    return row
      ? {
          cameraAllowed: row.cameraAllowed,
          microphoneAllowed: row.microphoneAllowed,
          screenShareAllowed: row.screenShareAllowed,
          removedAt: row.removedAt,
        }
      : { ...DEFAULT_CONTROLS, removedAt: null };
  }

  async function consentFor(
    exec: DbExecutor,
    sessionId: string,
    userId: string,
  ): Promise<RecordingConsent | null> {
    const [row] = await exec
      .select({ granted: classRecordingConsents.granted })
      .from(classRecordingConsents)
      .where(
        and(
          eq(classRecordingConsents.classSessionId, sessionId),
          eq(classRecordingConsents.userId, userId),
        ),
      );
    return row ? (row.granted ? "granted" : "declined") : null;
  }

  /** What the caller may do in this class right now. Every input comes from the database. */
  async function evaluate(
    ctx: ClassContext,
    now: Date,
    exec: DbExecutor = db,
  ): Promise<Evaluation> {
    const { session, actor } = ctx;
    const [controls, consent, recording] = await Promise.all([
      controlsFor(exec, session.id, actor.userId),
      consentFor(exec, session.id, actor.userId),
      activeRecording(exec, session.id),
    ]);
    const opens = joinOpensAt(session);
    const inWindow = now >= opens && now < session.endsAt;

    if (ctx.role === "host") {
      const canStart =
        inWindow && (session.status === "scheduled" || session.status === "completed");
      const base = { controls, consent, recording, canStart, canEnd: false, hidden: false };
      if (session.status === "cancelled") return { ...base, access: deny("CANCELLED") };
      if (session.status === "live") {
        return {
          ...base,
          canEnd: true,
          access: {
            allowed: true,
            permissions: hostPermissions(session.mode, { recordingAvailable }),
            limitedBy: null,
          },
        };
      }
      if (session.status === "completed") return { ...base, access: deny("ENDED") };
      return { ...base, access: deny(now < opens ? "TOO_EARLY" : "NOT_STARTED") };
    }

    const base = { controls, consent, recording, canStart: false, canEnd: false, hidden: false };
    const entitlements = await entitlementsFor(exec, actor.userId, now);
    const resolved = resolveStudentAccess({
      mode: session.mode,
      entitlements,
      controls,
      recording: { active: !!recording, consented: consent === "granted" },
    });
    if (!resolved.allowed) return { ...base, access: deny(resolved.reason) };
    if (session.status === "cancelled") return { ...base, access: deny("CANCELLED") };
    if (session.status === "completed") return { ...base, access: deny("ENDED") };
    if (session.status === "scheduled") {
      return { ...base, access: deny(now < opens ? "TOO_EARLY" : "NOT_STARTED") };
    }
    if (now >= session.endsAt) return { ...base, access: deny("ENDED") };
    if (controls.removedAt) return { ...base, access: deny("REMOVED") };
    if (session.lockedAt) return { ...base, access: deny("LOCKED") };
    return {
      ...base,
      hidden: !!recording && consent !== "granted",
      access: { allowed: true, permissions: resolved.permissions, limitedBy: resolved.limitedBy },
    };
  }

  async function names(exec: DbExecutor, ids: (string | null)[]) {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (unique.length === 0) return new Map<string, string>();
    const rows = await exec
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(inArray(users.id, unique));
    return new Map(rows.map((r) => [r.id, r.name]));
  }

  async function toDetail(ctx: ClassContext, ev: Evaluation, now: Date): Promise<ClassDetail> {
    const { session, batch } = ctx;
    const instructorNames = await names(db, [session.instructorId]);
    return {
      id: session.id,
      batch: { id: batch.id, name: batch.name, timeZone: batch.timeZone },
      title: session.title,
      startsAt: iso(session.startsAt),
      endsAt: iso(session.endsAt),
      mode: session.mode,
      status: session.status,
      instructor: session.instructorId
        ? {
            id: session.instructorId,
            name: instructorNames.get(session.instructorId) ?? "Instructor",
          }
        : null,
      startedAt: isoOrNull(session.startedAt),
      endedAt: isoOrNull(session.endedAt),
      cancelledReason: session.cancelledReason,
      joinOpensAt: iso(joinOpensAt(session)),
      locked: !!session.lockedAt,
      recording: {
        active: !!ev.recording,
        startedAt: isoOrNull(ev.recording?.startedAt ?? ev.recording?.createdAt),
      },
      viewer: {
        role: ctx.role,
        access: ev.access,
        canStart: ev.canStart,
        canEnd: ev.canEnd,
        recordingConsent: ev.consent,
      },
      serverTime: iso(now),
    };
  }

  function requireHost(ctx: ClassContext) {
    if (ctx.role !== "host") throw forbidden("Only the class's instructors can do that.");
  }

  function requireLive(session: SessionRow) {
    if (session.status !== "live" || !session.roomName) {
      throw new AppError("BUSINESS_RULE_VIOLATION", "This class isn't live.");
    }
    return session.roomName;
  }

  async function requireStudentOfBatch(exec: DbExecutor, batchId: string, userId: string) {
    const [row] = await exec
      .select({ id: batchMembers.id })
      .from(batchMembers)
      .where(
        and(
          eq(batchMembers.batchId, batchId),
          eq(batchMembers.userId, userId),
          eq(batchMembers.memberRole, "student"),
        ),
      )
      .limit(1);
    if (!row) throw new AppError("NOT_FOUND", "That student isn't in this batch.");
  }

  async function upsertControls(
    exec: DbExecutor,
    sessionId: string,
    userId: string,
    set: Partial<typeof classParticipantControls.$inferInsert>,
  ) {
    await exec
      .insert(classParticipantControls)
      .values({ classSessionId: sessionId, userId, ...set })
      .onConflictDoUpdate({
        target: [classParticipantControls.classSessionId, classParticipantControls.userId],
        set,
      });
  }

  /**
   * Re-applies a connected student's grants after something they depend on changed (host
   * decision, consent, recording). Hidden status can only change on a fresh connection, so a
   * student who must now be hidden is disconnected and rejoins with a new token.
   */
  async function refreshStudentGrants(session: SessionRow, userId: string) {
    const { gateway } = live();
    if (!session.roomName) return;
    const participant = await gateway.getParticipant(session.roomName, userId);
    if (!participant) return;
    const now = clock();
    const [controls, consent, recording, entitlements] = await Promise.all([
      controlsFor(db, session.id, userId),
      consentFor(db, session.id, userId),
      activeRecording(db, session.id),
      entitlementsFor(db, userId, now),
    ]);
    const resolved = resolveStudentAccess({
      mode: session.mode,
      entitlements,
      controls,
      recording: { active: !!recording, consented: consent === "granted" },
    });
    const mustHide = !!recording && consent !== "granted";
    // Visibility is fixed per connection: a change means a fresh token, so disconnect and the
    // client rejoins through POST /join (which re-checks everything).
    if (!resolved.allowed || controls.removedAt || mustHide !== participant.hidden) {
      await gateway.removeParticipant(session.roomName, userId);
      return;
    }
    await gateway.updateParticipant(session.roomName, userId, {
      grants: publishGrants(resolved.permissions),
    });
  }

  /** Segments for people still connected (covers webhooks that never arrived), then closes all. */
  async function closeSegments(
    exec: DbExecutor,
    session: SessionRow,
    at: Date,
    present: LiveParticipant[],
  ) {
    for (const p of present) {
      if (!p.isPerson || !UUID.test(p.identity)) continue;
      await exec
        .insert(classAttendanceSegments)
        .values({
          classSessionId: session.id,
          userId: p.identity,
          participantSid: p.sid,
          joinedAt: p.joinedAt > at ? at : p.joinedAt,
        })
        .onConflictDoNothing({ target: classAttendanceSegments.participantSid });
    }
    await exec
      .update(classAttendanceSegments)
      .set({ leftAt: sql`greatest(${classAttendanceSegments.joinedAt}, ${at})` })
      .where(
        and(
          eq(classAttendanceSegments.classSessionId, session.id),
          isNull(classAttendanceSegments.leftAt),
        ),
      );
  }

  async function rosterStudentIds(exec: DbExecutor, batchId: string) {
    const rows = await exec
      .select({ userId: batchMembers.userId })
      .from(batchMembers)
      .where(
        and(
          eq(batchMembers.batchId, batchId),
          eq(batchMembers.memberRole, "student"),
          eq(batchMembers.status, "active"),
        ),
      );
    return rows.map((r) => r.userId);
  }

  async function segmentsBySession(exec: DbExecutor, sessionId: string) {
    const rows = await exec
      .select()
      .from(classAttendanceSegments)
      .where(eq(classAttendanceSegments.classSessionId, sessionId))
      .orderBy(asc(classAttendanceSegments.joinedAt));
    const byUser = new Map<string, typeof rows>();
    for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
    return byUser;
  }

  /**
   * Writes attendance for every enrolled student (and any other student who connected): present
   * at or above the threshold of the scheduled duration, partial below it, absent if never
   * connected. Corrected records are left alone. Idempotent.
   */
  async function finalizeAttendance(exec: DbExecutor, session: SessionRow, endedAt: Date) {
    const scheduledSeconds = Math.round(
      (session.endsAt.getTime() - session.startsAt.getTime()) / 1000,
    );
    const segments = await segmentsBySession(exec, session.id);
    const roster = await rosterStudentIds(exec, session.batchId);
    const connectedStudents = [...segments.keys()].filter((id) => !roster.includes(id));
    const students = connectedStudents.length
      ? await exec
          .select({ id: users.id })
          .from(users)
          .where(and(inArray(users.id, connectedStudents), eq(users.role, "student")))
      : [];
    for (const studentId of [...roster, ...students.map((s) => s.id)]) {
      const mine = segments.get(studentId) ?? [];
      const seconds = connectedSeconds(mine, endedAt);
      const status = attendanceStatusFor(seconds, scheduledSeconds, ATTENDANCE_THRESHOLD_PERCENT);
      const values = {
        status,
        connectedSeconds: seconds,
        joinedAt: mine[0]?.joinedAt ?? null,
        leftAt: mine.length
          ? new Date(Math.max(...mine.map((s) => (s.leftAt ?? endedAt).getTime())))
          : null,
      };
      await exec
        .insert(attendanceRecords)
        .values({ classSessionId: session.id, studentId, ...values })
        .onConflictDoUpdate({
          target: [attendanceRecords.classSessionId, attendanceRecords.studentId],
          set: values,
          setWhere: isNull(attendanceRecords.correctedBy),
        });
    }
  }

  /** Ends a live class: closes the room, stops recording, records attendance. */
  async function endSession(
    sessionId: string,
    actor: Actor | null,
    meta: RequestMeta | null,
    reason: "host" | "overdue" | "room_finished",
  ) {
    const now = clock();
    const [before] = await db.select().from(classSessions).where(eq(classSessions.id, sessionId));
    if (!before || before.status !== "live") return;
    let present: LiveParticipant[] = [];
    if (deps.livekit && before.roomName && reason !== "room_finished") {
      const { gateway } = deps.livekit;
      present = await gateway.listParticipants(before.roomName);
      const recording = await activeRecording(db, sessionId);
      if (recording) await gateway.stopRecording(recording.egressId);
      await gateway.deleteRoom(before.roomName);
    }
    await db.transaction(async (tx) => {
      const [session] = await tx
        .select()
        .from(classSessions)
        .where(eq(classSessions.id, sessionId))
        .for("update");
      if (!session || session.status !== "live") return;
      await tx
        .update(classRecordings)
        .set({ status: "stopping", stoppedBy: actor?.userId ?? null })
        .where(
          and(
            eq(classRecordings.classSessionId, sessionId),
            inArray(classRecordings.status, ["starting", "active"]),
          ),
        );
      await closeSegments(tx, session, now, present);
      await tx
        .update(classSessions)
        .set({ status: "completed", endedAt: now, lockedAt: null })
        .where(eq(classSessions.id, sessionId));
      await finalizeAttendance(tx, session, now);
      await recordAudit(tx, {
        actor,
        action: "class.end",
        entityType: "class_session",
        entityId: sessionId,
        before: { status: "live" },
        after: { status: "completed", reason },
        meta,
      });
    });
  }

  function roomMetadata(session: SessionRow, extra: { spotlight?: string | null } = {}) {
    return JSON.stringify({
      classId: session.id,
      mode: session.mode,
      spotlight: extra.spotlight ?? null,
    });
  }

  async function rate(key: string, rule: RateLimitRule) {
    await consumeRateLimit(db, key, rule, clock());
  }

  return {
    /** A class with the caller's access, for the lobby and the classroom header. */
    async get(actorOrNull: Actor | null, classId: string): Promise<ClassDetail> {
      const ctx = await loadContext(actorOrNull, classId);
      const now = clock();
      return toDetail(ctx, await evaluate(ctx, now), now);
    },

    /** Students: their own attendance, newest class first, with a summary across all of it. */
    async myAttendance(
      actorOrNull: Actor | null,
      rawQuery: Partial<ListMyAttendanceQuery>,
    ): Promise<MyAttendancePage> {
      const actor = requireActor(actorOrNull);
      const query = listMyAttendanceQuerySchema.parse(rawQuery);
      const cursor = decodeCursor(query.cursor);
      const mine = and(
        eq(attendanceRecords.studentId, actor.userId),
        query.batchId ? eq(classSessions.batchId, query.batchId) : undefined,
      );
      const rows = await db
        .select({
          id: attendanceRecords.id,
          status: attendanceRecords.status,
          connectedSeconds: attendanceRecords.connectedSeconds,
          correctedBy: attendanceRecords.correctedBy,
          classId: classSessions.id,
          title: classSessions.title,
          startsAt: classSessions.startsAt,
          endsAt: classSessions.endsAt,
          mode: classSessions.mode,
          batchId: batches.id,
          batchName: batches.name,
        })
        .from(attendanceRecords)
        .innerJoin(classSessions, eq(classSessions.id, attendanceRecords.classSessionId))
        .innerJoin(batches, eq(batches.id, classSessions.batchId))
        .where(
          and(
            mine,
            cursor
              ? or(
                  lt(classSessions.startsAt, cursor.createdAt),
                  and(
                    eq(classSessions.startsAt, cursor.createdAt),
                    lt(attendanceRecords.id, cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(desc(classSessions.startsAt), desc(attendanceRecords.id))
        .limit(query.limit + 1);
      const counts = await db
        .select({ status: attendanceRecords.status, n: sql<number>`count(*)::int` })
        .from(attendanceRecords)
        .innerJoin(classSessions, eq(classSessions.id, attendanceRecords.classSessionId))
        .where(mine)
        .groupBy(attendanceRecords.status);
      const by = (status: string) => counts.find((c) => c.status === status)?.n ?? 0;
      const summary: AttendanceSummary = {
        total: counts.reduce((sum, c) => sum + c.n, 0),
        present: by("present"),
        partial: by("partial"),
        absent: by("absent"),
        excused: by("excused"),
        rate: null,
      };
      const counted = summary.total - summary.excused;
      summary.rate = counted > 0 ? (summary.present + summary.partial * 0.5) / counted : null;
      const more = rows.length > query.limit;
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: page.map((r) => ({
          id: r.id,
          class: {
            id: r.classId,
            title: r.title,
            startsAt: iso(r.startsAt),
            endsAt: iso(r.endsAt),
            mode: r.mode,
          },
          batch: { id: r.batchId, name: r.batchName },
          status: r.status,
          connectedSeconds: r.connectedSeconds,
          scheduledSeconds: Math.round((r.endsAt.getTime() - r.startsAt.getTime()) / 1000),
          corrected: r.correctedBy !== null,
        })),
        page: {
          nextCursor: more && last ? encodeCursor({ createdAt: last.startsAt, id: last.id }) : null,
        },
        summary,
      };
    },

    /** Classes across the caller's batches (default: yesterday to two weeks ahead). */
    async list(actorOrNull: Actor | null, query: ListClassesQuery): Promise<ClassListItem[]> {
      const actor = requireActor(actorOrNull);
      const now = clock();
      const from = query.from ? new Date(query.from) : new Date(now.getTime() - DAY);
      const to = query.to ? new Date(query.to) : new Date(now.getTime() + 14 * DAY);
      if (to <= from || to.getTime() - from.getTime() > 92 * DAY) {
        throw new AppError("VALIDATION_FAILED", "Ask for at most 92 days at a time.");
      }
      const memberships = await db
        .select({ batchId: batchMembers.batchId, memberRole: batchMembers.memberRole })
        .from(batchMembers)
        .where(and(eq(batchMembers.userId, actor.userId), eq(batchMembers.status, "active")));
      const roles = new Map<string, ClassroomRole>(
        memberships
          .filter((m) =>
            m.memberRole === "student"
              ? actor.role === "student" && actor.permissions.has("classes.join")
              : actor.role === "instructor" && actor.permissions.has("classes.manage_assigned"),
          )
          .map((m) => [m.batchId, m.memberRole === "student" ? "student" : "host"]),
      );
      const isAdmin = actor.role === "super_admin";
      if (!isAdmin && roles.size === 0) return [];
      const rows = await db
        .select({ session: classSessions, batch: batches })
        .from(classSessions)
        .innerJoin(batches, eq(batches.id, classSessions.batchId))
        .where(
          and(
            isAdmin ? undefined : inArray(classSessions.batchId, [...roles.keys()]),
            gte(classSessions.endsAt, from),
            lt(classSessions.startsAt, to),
          ),
        )
        .orderBy(asc(classSessions.startsAt))
        .limit(500);
      const instructorNames = await names(
        db,
        rows.map((r) => r.session.instructorId),
      );
      return rows.map(({ session, batch }) => ({
        id: session.id,
        batch: { id: batch.id, name: batch.name, timeZone: batch.timeZone },
        title: session.title,
        startsAt: iso(session.startsAt),
        endsAt: iso(session.endsAt),
        mode: session.mode,
        status: session.status,
        instructor: session.instructorId
          ? {
              id: session.instructorId,
              name: instructorNames.get(session.instructorId) ?? "Instructor",
            }
          : null,
        role: roles.get(batch.id) ?? "host",
      }));
    },

    /**
     * Credentials for the class room. Checked in order: signed in; (students) an active
     * membership; enrolment in the batch; the class mode and the add-on it needs; the class's
     * status, join window, lock and removals. The token carries only the resulting grants.
     */
    async join(actorOrNull: Actor | null, classId: string, meta: RequestMeta): Promise<ClassJoin> {
      const actor = requireActor(actorOrNull);
      const lk = live();
      const now = clock();
      if (actor.role === "student") {
        const entitlements = await entitlementsFor(db, actor.userId, now);
        if (!entitlements.has("live.base")) throw denial("SUBSCRIPTION_REQUIRED");
      }
      const ctx = await loadContext(actor, classId);
      const ev = await evaluate(ctx, now);
      if (!ev.access.allowed) throw denial(ev.access.reason);
      await rate(`class-join:${actor.userId}`, RATE.join);

      const room = ctx.session.roomName!;
      // Recreates the room if LiveKit closed it (empty timeout) while the class is still live.
      await lk.gateway.createRoom({
        name: room,
        emptyTimeoutSeconds: EMPTY_TIMEOUT_SECONDS,
        departureTimeoutSeconds: DEPARTURE_TIMEOUT_SECONDS,
        maxParticipants: ctx.batch.capacity + 10,
        metadata: roomMetadata(ctx.session),
      });
      const token = await lk.credentials.mintToken({
        room,
        identity: actor.userId,
        name: actor.name,
        ttlSeconds: TOKEN_TTL_SECONDS,
        grants: publishGrants(ev.access.permissions, { hidden: ev.hidden }),
        attributes: { role: ctx.role },
      });
      void meta;
      return {
        serverUrl: lk.config.url,
        token,
        expiresAt: iso(new Date(now.getTime() + TOKEN_TTL_SECONDS * 1000)),
        identity: actor.userId,
        permissions: ev.access.permissions,
        limitedBy: ev.access.limitedBy,
        class: await toDetail(ctx, ev, now),
      };
    },

    /** Hosts: opens the room (from 15 minutes before the start until the scheduled end). */
    async start(
      actorOrNull: Actor | null,
      classId: string,
      meta: RequestMeta,
    ): Promise<ClassDetail> {
      const lk = live();
      const now = clock();
      const pre = await loadContext(actorOrNull, classId);
      requireHost(pre);
      if (pre.session.status === "live") return toDetail(pre, await evaluate(pre, now), now);
      const ev = await evaluate(pre, now);
      if (!ev.canStart) {
        throw denial(ev.access.allowed ? "NOT_STARTED" : ev.access.reason);
      }
      // A fresh room per start: late webhooks from an earlier room can't touch this one.
      const roomName = `class-${randomUUID()}`;
      await lk.gateway.createRoom({
        name: roomName,
        emptyTimeoutSeconds: EMPTY_TIMEOUT_SECONDS,
        departureTimeoutSeconds: DEPARTURE_TIMEOUT_SECONDS,
        maxParticipants: pre.batch.capacity + 10,
        metadata: roomMetadata(pre.session),
      });
      await db.transaction(async (tx) => {
        const ctx = await loadContext(pre.actor, classId, tx, { lock: true });
        if (ctx.session.status === "live") return;
        if (ctx.session.status === "cancelled") throw denial("CANCELLED");
        await tx
          .update(classSessions)
          .set({
            status: "live",
            roomName,
            startedAt: ctx.session.startedAt ?? now,
            endedAt: null,
            lockedAt: null,
          })
          .where(eq(classSessions.id, classId));
        await recordAudit(tx, {
          actor: pre.actor,
          action: "class.start",
          entityType: "class_session",
          entityId: classId,
          before: { status: ctx.session.status },
          after: { status: "live" },
          meta,
        });
        // Tell the batch, once per class (a reopened class doesn't notify again).
        const members = await tx
          .select({ userId: batchMembers.userId })
          .from(batchMembers)
          .where(and(eq(batchMembers.batchId, ctx.batch.id), eq(batchMembers.status, "active")));
        await queueNotifications(
          tx,
          members
            .filter((m) => m.userId !== pre.actor.userId)
            .map((m) => ({
              userId: m.userId,
              category: "class" as const,
              title: `${ctx.batch.name} is live`,
              body: `${ctx.session.title} has started. Tap to join.`,
              data: { classSessionId: classId, batchId: ctx.batch.id },
              dedupeKey: `class-live:${classId}:${m.userId}`,
            })),
        );
      });
      const ctx = await loadContext(pre.actor, classId);
      return toDetail(ctx, await evaluate(ctx, now), now);
    },

    /** Hosts: ends the class for everyone and records attendance. */
    async end(actorOrNull: Actor | null, classId: string, meta: RequestMeta): Promise<ClassDetail> {
      live();
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      if (ctx.session.status !== "live") {
        if (ctx.session.status === "completed") {
          const now = clock();
          return toDetail(ctx, await evaluate(ctx, now), now);
        }
        throw new AppError("BUSINESS_RULE_VIOLATION", "This class isn't live.");
      }
      await endSession(classId, ctx.actor, meta, "host");
      const after = await loadContext(ctx.actor, classId);
      const now = clock();
      return toDetail(after, await evaluate(after, now), now);
    },

    /** Students: raise or lower their own hand (a server-set participant attribute). */
    async setHand(
      actorOrNull: Actor | null,
      classId: string,
      raised: boolean,
    ): Promise<{ raised: boolean }> {
      const { gateway } = live();
      const ctx = await loadContext(actorOrNull, classId);
      if (ctx.role !== "student") throw forbidden("Only students raise hands.");
      const room = requireLive(ctx.session);
      await rate(`class-hand:${ctx.actor.userId}`, RATE.hand);
      if (!(await gateway.getParticipant(room, ctx.actor.userId))) {
        throw new AppError("BUSINESS_RULE_VIOLATION", "Join the class first.");
      }
      await gateway.updateParticipant(room, ctx.actor.userId, {
        attributes: { hand: raised ? iso(clock()) : "" },
      });
      return { raised };
    },

    /** Hosts: act on one student. */
    async participantAction(
      actorOrNull: Actor | null,
      classId: string,
      userId: string,
      body: ParticipantActionRequest,
      meta: RequestMeta,
    ): Promise<{ ok: true }> {
      const { gateway } = live();
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      await rate(`class-action:${ctx.actor.userId}`, RATE.action);
      await requireStudentOfBatch(db, ctx.session.batchId, userId);
      const perms = hostPermissions(ctx.session.mode, { recordingAvailable });
      const audit = (action: string, after: unknown) =>
        recordAudit(db, {
          actor: ctx.actor,
          action,
          entityType: "class_session",
          entityId: classId,
          after: { userId, ...(after as object) },
          meta,
        });

      switch (body.action) {
        case "mute": {
          const room = requireLive(ctx.session);
          const participant = await gateway.getParticipant(room, userId);
          const tracks = participant?.tracks.filter(
            (t) =>
              t.source === body.source ||
              (body.source === "screen_share" && t.source === "screen_share_audio"),
          );
          if (!tracks?.length) throw new AppError("NOT_FOUND", "That student isn't sharing it.");
          for (const t of tracks) await gateway.muteTrack(room, userId, t.sid);
          await audit("class.participant_mute", { source: body.source });
          return { ok: true };
        }
        case "lower_hand": {
          const room = requireLive(ctx.session);
          if (await gateway.getParticipant(room, userId)) {
            await gateway.updateParticipant(room, userId, { attributes: { hand: "" } });
          }
          return { ok: true };
        }
        case "remove": {
          await upsertControls(db, classId, userId, {
            removedAt: clock(),
            removedBy: ctx.actor.userId,
          });
          if (ctx.session.roomName && ctx.session.status === "live") {
            await gateway.removeParticipant(ctx.session.roomName, userId);
          }
          await audit("class.participant_remove", {});
          return { ok: true };
        }
        case "readmit": {
          await upsertControls(db, classId, userId, { removedAt: null, removedBy: null });
          await audit("class.participant_readmit", {});
          return { ok: true };
        }
        case "set_devices": {
          if (body.screenShare !== undefined && !perms.canUseAdvancedControls) {
            throw new AppError(
              "BUSINESS_RULE_VIOLATION",
              "Students can share their screen in Premium classes only.",
            );
          }
          const set = {
            ...(body.camera !== undefined && { cameraAllowed: body.camera }),
            ...(body.microphone !== undefined && { microphoneAllowed: body.microphone }),
            ...(body.screenShare !== undefined && { screenShareAllowed: body.screenShare }),
          };
          if (Object.keys(set).length === 0) {
            throw new AppError("VALIDATION_FAILED", "Choose at least one device.");
          }
          await upsertControls(db, classId, userId, set);
          if (ctx.session.status === "live") {
            await refreshStudentGrants(ctx.session, userId);
          }
          await audit("class.participant_devices", set);
          return { ok: true };
        }
      }
    },

    /** Hosts: act on the whole room. */
    async control(
      actorOrNull: Actor | null,
      classId: string,
      body: ClassControlRequest,
      meta: RequestMeta,
    ): Promise<ClassDetail> {
      const { gateway } = live();
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      const room = requireLive(ctx.session);
      await rate(`class-action:${ctx.actor.userId}`, RATE.action);
      const perms = hostPermissions(ctx.session.mode, { recordingAvailable });
      const students = async () =>
        (await gateway.listParticipants(room)).filter(
          (p) => p.isPerson && p.identity !== ctx.actor.userId && p.attributes.role !== "host",
        );

      switch (body.action) {
        case "lock": {
          await db
            .update(classSessions)
            .set({ lockedAt: body.locked ? clock() : null })
            .where(eq(classSessions.id, classId));
          await recordAudit(db, {
            actor: ctx.actor,
            action: body.locked ? "class.lock" : "class.unlock",
            entityType: "class_session",
            entityId: classId,
            meta,
          });
          break;
        }
        case "mute_all": {
          if (!perms.canUseAdvancedControls) {
            throw new AppError("BUSINESS_RULE_VIOLATION", "Mute all is a Premium host control.");
          }
          for (const p of await students()) {
            for (const t of p.tracks.filter((t) => t.source === "microphone" && !t.muted)) {
              await gateway.muteTrack(room, p.identity, t.sid);
            }
          }
          await recordAudit(db, {
            actor: ctx.actor,
            action: "class.mute_all",
            entityType: "class_session",
            entityId: classId,
            meta,
          });
          break;
        }
        case "lower_all_hands": {
          for (const p of await students()) {
            if (p.attributes.hand) {
              await gateway.updateParticipant(room, p.identity, { attributes: { hand: "" } });
            }
          }
          break;
        }
        case "spotlight": {
          if (ctx.session.mode === "regular") {
            throw new AppError(
              "BUSINESS_RULE_VIOLATION",
              "Spotlight is for Interactive and Premium classes.",
            );
          }
          if (body.userId) {
            const present = await gateway.getParticipant(room, body.userId);
            if (!present) throw new AppError("NOT_FOUND", "That person isn't in the class.");
          }
          await gateway.updateRoomMetadata(
            room,
            roomMetadata(ctx.session, { spotlight: body.userId }),
          );
          break;
        }
      }
      const after = await loadContext(ctx.actor, classId);
      const now = clock();
      return toDetail(after, await evaluate(after, now), now);
    },

    /** Students in Premium classes: whether they agree to be recorded in this class. */
    async setRecordingConsent(
      actorOrNull: Actor | null,
      classId: string,
      body: RecordingConsentRequest,
      meta: RequestMeta,
    ): Promise<ClassDetail> {
      const ctx = await loadContext(actorOrNull, classId);
      if (ctx.role !== "student") throw forbidden("Only students give recording consent.");
      if (ctx.session.mode !== "premium") {
        throw new AppError("BUSINESS_RULE_VIOLATION", "Only Premium classes are recorded.");
      }
      if (ctx.session.status === "completed" || ctx.session.status === "cancelled") {
        throw denial(ctx.session.status === "completed" ? "ENDED" : "CANCELLED");
      }
      const now = clock();
      const before = await consentFor(db, classId, ctx.actor.userId);
      await db.transaction(async (tx) => {
        await tx
          .insert(classRecordingConsents)
          .values({
            classSessionId: classId,
            userId: ctx.actor.userId,
            granted: body.granted,
            decidedAt: now,
          })
          .onConflictDoUpdate({
            target: [classRecordingConsents.classSessionId, classRecordingConsents.userId],
            set: { granted: body.granted, decidedAt: now },
          });
        await recordAudit(tx, {
          actor: ctx.actor,
          action: "class.recording_consent",
          entityType: "class_session",
          entityId: classId,
          before: { consent: before },
          after: { consent: body.granted ? "granted" : "declined" },
          meta,
        });
      });
      if (ctx.session.status === "live" && deps.livekit) {
        await refreshStudentGrants(ctx.session, ctx.actor.userId);
      }
      const after = await loadContext(ctx.actor, classId);
      return toDetail(after, await evaluate(after, now), now);
    },

    /**
     * Hosts in Premium classes: start or stop a room-composite recording to private storage.
     * Starting needs every student in the room to have consented; students who join later
     * without consent watch hidden, so they are never recorded.
     */
    async recording(
      actorOrNull: Actor | null,
      classId: string,
      body: RecordingRequest,
      meta: RequestMeta,
    ): Promise<ClassRecording> {
      const { gateway } = live();
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      const room = requireLive(ctx.session);
      if (!hostPermissions(ctx.session.mode, { recordingAvailable: true }).canRecord) {
        throw new AppError("BUSINESS_RULE_VIOLATION", "Only Premium classes can be recorded.");
      }
      if (!recordingAvailable) {
        throw new AppError("SERVICE_UNAVAILABLE", "Recording isn't set up on this platform yet.");
      }
      const now = clock();

      if (body.action === "stop") {
        const current = await activeRecording(db, classId);
        if (!current) throw new AppError("BUSINESS_RULE_VIOLATION", "Nothing is being recorded.");
        await gateway.stopRecording(current.egressId);
        const [row] = await db
          .update(classRecordings)
          .set({ status: "stopping", stoppedBy: ctx.actor.userId })
          .where(eq(classRecordings.id, current.id))
          .returning();
        await recordAudit(db, {
          actor: ctx.actor,
          action: "class.recording_stop",
          entityType: "class_session",
          entityId: classId,
          after: { recordingId: current.id },
          meta,
        });
        return toRecording(row!);
      }

      if (await activeRecording(db, classId)) {
        throw new AppError("CONFLICT", "This class is already being recorded.");
      }
      const present = (await gateway.listParticipants(room)).filter(
        (p) => p.isPerson && UUID.test(p.identity) && p.attributes.role !== "host",
      );
      if (present.length > 0) {
        const consents = await db
          .select({ userId: classRecordingConsents.userId })
          .from(classRecordingConsents)
          .where(
            and(
              eq(classRecordingConsents.classSessionId, classId),
              eq(classRecordingConsents.granted, true),
              inArray(
                classRecordingConsents.userId,
                present.map((p) => p.identity),
              ),
            ),
          );
        const consented = new Set(consents.map((c) => c.userId));
        const pending = present.filter((p) => !consented.has(p.identity));
        if (pending.length > 0) {
          throw new AppError(
            "BUSINESS_RULE_VIOLATION",
            "Some students in the room haven't agreed to be recorded.",
            {
              details: {
                pendingConsent: pending.map((p) => ({ userId: p.identity, name: p.name })),
              },
            },
          );
        }
      }
      const stamp = now.toISOString().replace(/[:.]/g, "-");
      const storageKey = `recordings/${ctx.session.batchId}/${classId}/${stamp}-${randomUUID().slice(0, 8)}.mp4`;
      const { egressId } = await gateway.startRecording(room, storageKey);
      try {
        const [row] = await db
          .insert(classRecordings)
          .values({
            classSessionId: classId,
            egressId,
            status: "starting",
            startedBy: ctx.actor.userId,
            storageKey,
            startedAt: now,
          })
          .returning();
        await recordAudit(db, {
          actor: ctx.actor,
          action: "class.recording_start",
          entityType: "class_session",
          entityId: classId,
          after: { recordingId: row!.id },
          meta,
        });
        return toRecording(row!);
      } catch (error) {
        await gateway.stopRecording(egressId);
        if (isUniqueViolation(error)) {
          throw new AppError("CONFLICT", "This class is already being recorded.");
        }
        throw error;
      }
    },

    /** Staff: who attended (final after the class ends, live before). */
    async attendance(actorOrNull: Actor | null, classId: string): Promise<ClassAttendance> {
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      if (
        ctx.access.viewerRole !== "admin" &&
        !ctx.actor.permissions.has("attendance.manage_assigned")
      ) {
        throw forbidden();
      }
      const { session } = ctx;
      const now = clock();
      const final = session.status === "completed";
      const scheduledSeconds = Math.round(
        (session.endsAt.getTime() - session.startsAt.getTime()) / 1000,
      );
      const [records, segments, roster] = await Promise.all([
        db.select().from(attendanceRecords).where(eq(attendanceRecords.classSessionId, classId)),
        segmentsBySession(db, classId),
        rosterStudentIds(db, session.batchId),
      ]);
      const recordBy = new Map(records.map((r) => [r.studentId, r]));
      const ids = [...new Set([...roster, ...records.map((r) => r.studentId), ...segments.keys()])];
      const people = ids.length
        ? await db
            .select({ id: users.id, name: users.name, role: users.role })
            .from(users)
            .where(inArray(users.id, ids))
        : [];
      const entries: ClassAttendanceEntry[] = people
        .filter((p) => p.role === "student")
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((p) => {
          const record = recordBy.get(p.id);
          const mine = segments.get(p.id) ?? [];
          const liveSeconds = connectedSeconds(mine, now);
          const inRoom = session.status === "live" && mine.some((s) => !s.leftAt);
          return {
            student: { id: p.id, name: p.name },
            status:
              record?.status ??
              (session.status === "live" && liveSeconds > 0
                ? attendanceStatusFor(liveSeconds, scheduledSeconds)
                : null),
            connectedSeconds: record?.connectedSeconds ?? liveSeconds,
            joinedAt: isoOrNull(record?.joinedAt ?? mine[0]?.joinedAt),
            leftAt: isoOrNull(record?.leftAt ?? null),
            inRoom,
            corrected: !!record?.correctedBy,
            correctionReason: record?.correctionReason ?? null,
          };
        });
      return {
        classId,
        status: session.status,
        final,
        thresholdPercent: ATTENDANCE_THRESHOLD_PERCENT,
        scheduledSeconds,
        entries,
      };
    },

    /** Staff: correct one student's attendance after the class (audit logged). */
    async correctAttendance(
      actorOrNull: Actor | null,
      classId: string,
      studentId: string,
      body: CorrectAttendanceRequest,
      meta: RequestMeta,
    ): Promise<ClassAttendanceEntry> {
      const ctx = await loadContext(actorOrNull, classId);
      requireHost(ctx);
      if (
        ctx.access.viewerRole !== "admin" &&
        !ctx.actor.permissions.has("attendance.manage_assigned")
      ) {
        throw forbidden();
      }
      if (ctx.session.status !== "completed") {
        throw new AppError(
          "BUSINESS_RULE_VIOLATION",
          "Attendance can be corrected after the class ends.",
        );
      }
      await requireStudentOfBatch(db, ctx.session.batchId, studentId);
      const row = await db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(attendanceRecords)
          .where(
            and(
              eq(attendanceRecords.classSessionId, classId),
              eq(attendanceRecords.studentId, studentId),
            ),
          )
          .for("update");
        const set = {
          status: body.status,
          correctedBy: ctx.actor.userId,
          correctionReason: body.reason,
        };
        const [saved] = await tx
          .insert(attendanceRecords)
          .values({ classSessionId: classId, studentId, ...set })
          .onConflictDoUpdate({
            target: [attendanceRecords.classSessionId, attendanceRecords.studentId],
            set,
          })
          .returning();
        await recordAudit(tx, {
          actor: ctx.actor,
          action: "attendance.correct",
          entityType: "class_session",
          entityId: classId,
          before: before ? { studentId, status: before.status } : { studentId, status: null },
          after: { studentId, status: body.status, reason: body.reason },
          meta,
        });
        return saved!;
      });
      const [student] = await db
        .select({ id: users.id, name: users.name })
        .from(users)
        .where(eq(users.id, studentId));
      return {
        student: { id: studentId, name: student?.name ?? "Student" },
        status: row.status,
        connectedSeconds: row.connectedSeconds,
        joinedAt: isoOrNull(row.joinedAt),
        leftAt: isoOrNull(row.leftAt),
        inRoom: false,
        corrected: true,
        correctionReason: row.correctionReason,
      };
    },

    /** Verifies a raw LiveKit webhook delivery (throws WebhookVerificationError). */
    async verifyWebhook(body: string, authorization: string | null): Promise<LiveKitEvent> {
      return live().credentials.verifyWebhook(body, authorization);
    },

    /**
     * A verified LiveKit webhook. Each event id is handled once (redeliveries are ignored), in
     * one transaction with its effects. Events for rooms we didn't create are ignored.
     */
    async handleWebhook(event: LiveKitEvent): Promise<{ handled: boolean }> {
      let finishedSessionId: string | null = null;
      let refreshAfterRecording: SessionRow | null = null;
      const handled = await db.transaction(async (tx) => {
        const [inserted] = await tx
          .insert(livekitWebhookEvents)
          .values({ eventId: event.id, eventType: event.event, roomName: event.roomName })
          .onConflictDoNothing({ target: livekitWebhookEvents.eventId })
          .returning({ id: livekitWebhookEvents.id });
        if (!inserted) return false;
        if (!event.roomName) return true;
        const [session] = await tx
          .select()
          .from(classSessions)
          .where(eq(classSessions.roomName, event.roomName));
        if (!session) return true;

        const p = event.participant;
        switch (event.event) {
          case "participant_joined": {
            if (!p || !p.isPerson || !UUID.test(p.identity)) break;
            const [user] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.id, p.identity));
            if (!user) break;
            await tx
              .insert(classAttendanceSegments)
              .values({
                classSessionId: session.id,
                userId: p.identity,
                participantSid: p.sid,
                joinedAt: p.joinedAt ?? event.createdAt,
              })
              .onConflictDoNothing({ target: classAttendanceSegments.participantSid });
            break;
          }
          case "participant_left":
          case "participant_connection_aborted": {
            if (!p || !p.isPerson || !UUID.test(p.identity)) break;
            const [user] = await tx
              .select({ id: users.id })
              .from(users)
              .where(eq(users.id, p.identity));
            if (!user) break;
            const joinedAt = p.joinedAt ?? event.createdAt;
            const leftAt = event.createdAt < joinedAt ? joinedAt : event.createdAt;
            await tx
              .insert(classAttendanceSegments)
              .values({
                classSessionId: session.id,
                userId: p.identity,
                participantSid: p.sid,
                joinedAt,
                leftAt,
              })
              .onConflictDoUpdate({
                target: classAttendanceSegments.participantSid,
                set: { leftAt: sql`greatest(${classAttendanceSegments.joinedAt}, ${leftAt})` },
                setWhere: isNull(classAttendanceSegments.leftAt),
              });
            break;
          }
          case "room_finished": {
            if (session.status === "live") finishedSessionId = session.id;
            break;
          }
          case "egress_started":
          case "egress_updated":
          case "egress_ended": {
            const e = event.egress;
            if (!e) break;
            const [recording] = await tx
              .select()
              .from(classRecordings)
              .where(eq(classRecordings.egressId, e.egressId));
            if (!recording || recording.status === "completed" || recording.status === "failed")
              break;
            const status =
              e.status === "active"
                ? "active"
                : e.status === "ending"
                  ? "stopping"
                  : e.status === "complete" || e.status === "limit_reached"
                    ? "completed"
                    : e.status === "starting"
                      ? "starting"
                      : "failed";
            await tx
              .update(classRecordings)
              .set({
                status,
                startedAt: e.startedAt ?? recording.startedAt,
                endedAt:
                  status === "completed" || status === "failed"
                    ? (e.endedAt ?? event.createdAt)
                    : null,
                durationSeconds: e.durationSeconds ?? recording.durationSeconds,
                sizeBytes: e.sizeBytes ?? recording.sizeBytes,
                error:
                  e.error ??
                  (e.status === "limit_reached" ? "Recording time limit reached." : null),
              })
              .where(eq(classRecordings.id, recording.id));
            if ((status === "completed" || status === "failed") && session.status === "live") {
              refreshAfterRecording = session;
            }
            break;
          }
          default:
            break;
        }
        return true;
      });
      if (finishedSessionId) await endSession(finishedSessionId, null, null, "room_finished");
      const toRefresh = refreshAfterRecording as SessionRow | null;
      if (toRefresh?.roomName && deps.livekit) {
        // Students hidden while the recording ran rejoin to become visible again.
        const participants = await deps.livekit.gateway.listParticipants(toRefresh.roomName);
        for (const participant of participants) {
          if (!participant.isPerson || participant.attributes.role === "host") continue;
          await refreshStudentGrants(toRefresh, participant.identity);
        }
      }
      return { handled };
    },

    /** Cron: ends classes still live OVERRUN_MINUTES after their scheduled end. */
    async closeOverdue(): Promise<{ ended: number }> {
      const now = clock();
      const overdue = await db
        .select({ id: classSessions.id })
        .from(classSessions)
        .where(
          and(
            eq(classSessions.status, "live"),
            lt(classSessions.endsAt, new Date(now.getTime() - OVERRUN_MINUTES * MINUTE)),
          ),
        );
      for (const s of overdue) await endSession(s.id, null, null, "overdue");
      return { ended: overdue.length };
    },
  };
}

function toRecording(row: RecordingRow): ClassRecording {
  return {
    id: row.id,
    status: row.status,
    startedAt: isoOrNull(row.startedAt),
    endedAt: isoOrNull(row.endedAt),
    durationSeconds: row.durationSeconds,
  };
}

export type ClassroomService = ReturnType<typeof createClassroomService>;
