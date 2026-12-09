import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import type {
  AttendanceRecord,
  Batch,
  ClassroomAccess,
  ClassroomMode,
  ClassSession,
  EntitlementKey,
  InstructorProfile,
  Material,
  Plan,
  PlanKind,
  Program,
  StudentProfile,
  Subscription,
  UserSummary,
} from "@repo/contracts";
import { resolveStudentAccess } from "@repo/core";
import { BATCHES, ENROLLMENTS } from "./fixtures/batches";
import { PLANS, PROGRAMS, SETTINGS } from "./fixtures/catalog";
import { ALL_USERS, INSTRUCTOR_PROFILES, PERSONAS, STUDENTS } from "./fixtures/people";
import { createTimeline, type Timeline } from "./fixtures/timeline";

/**
 * Read layer for the UI preview. Every function here is shaped like the API/service call that
 * will replace it (roadmap Phases 2–7), so screens never touch fixtures directly.
 * Static catalog reads stay synchronous-safe for prerendering; time-based reads opt into
 * request-time rendering via `connection()`.
 */

const DAY = 86_400_000;

/* ───────────────────────────── Static catalog ───────────────────────────── */

export function listPrograms(): Program[] {
  return PROGRAMS;
}
export function getProgram(slug: string): Program | undefined {
  return PROGRAMS.find((p) => p.slug === slug);
}
export function listInstructorProfiles(options: { featuredOnly?: boolean } = {}) {
  return INSTRUCTOR_PROFILES.filter((p) => !options.featuredOnly || p.featured);
}
export function getInstructorProfile(slug: string): InstructorProfile | undefined {
  return INSTRUCTOR_PROFILES.find((p) => p.slug === slug);
}
export function listPlans(kind: PlanKind): Plan[] {
  return PLANS.filter((p) => p.kind === kind && p.active);
}
export function getPlan(id: string): Plan | undefined {
  return PLANS.find((p) => p.id === id);
}
export function getSettings() {
  return SETTINGS;
}
export function getPersona(area: "student" | "instructor" | "admin"): UserSummary {
  return PERSONAS[area];
}
export function getStudentProfile(id: string): StudentProfile | undefined {
  return STUDENTS.find((s) => s.id === id);
}
export function getUser(id: string): UserSummary | undefined {
  return ALL_USERS.find((u) => u.id === id);
}
export function getBatch(id: string): Batch | undefined {
  return BATCHES.find((b) => b.id === id);
}
export function instructorProfileForUser(userId: string): InstructorProfile | undefined {
  return INSTRUCTOR_PROFILES.find((p) => p.userId === userId);
}
/** Active batches taught by an instructor (public instructor profile). */
export function listPublicBatchesForInstructor(userId: string) {
  return BATCHES.filter(
    (b) =>
      b.status === "active" &&
      (b.primaryInstructorId === userId || b.assistantInstructorIds.includes(userId)),
  ).map((b) => ({ batch: b, program: getProgram(b.programSlug) }));
}

/* ───────────────────────────── Time-based data ──────────────────────────── */

/** One timeline per request. */
const getTimeline = cache(async (): Promise<Timeline & { now: Date }> => {
  await connection();
  const now = new Date();
  return { now, ...createTimeline(now) };
});

export async function getNow(): Promise<Date> {
  return (await getTimeline()).now;
}

export interface SessionView extends ClassSession {
  batch: Batch;
  instructor: UserSummary;
}

function toSessionView(session: ClassSession): SessionView {
  const batch = getBatch(session.batchId)!;
  return { ...session, batch, instructor: getUser(batch.primaryInstructorId)! };
}

function activeEnrollments(filter: { studentId?: string; batchId?: string }) {
  return ENROLLMENTS.filter(
    (e) =>
      e.status === "active" &&
      (!filter.studentId || e.studentId === filter.studentId) &&
      (!filter.batchId || e.batchId === filter.batchId),
  );
}

/* Membership ---------------------------------------------------------------- */

export interface MembershipSummary {
  base: { subscription: Subscription; plan: Plan } | null;
  addons: Array<{ subscription: Subscription; plan: Plan }>;
  entitlements: EntitlementKey[];
  daysLeft: number | null;
}

const LIVE_STATUSES: Subscription["status"][] = ["active", "grace"];

function membershipFrom(t: Timeline & { now: Date }, userId: string): MembershipSummary {
  const mine = t.subscriptions.filter((s) => s.userId === userId);
  const current = mine
    .filter((s) => s.parentSubscriptionId === null)
    .sort((a, b) => b.endsAt.localeCompare(a.endsAt))[0];
  const basePlan = current ? getPlan(current.planId) : undefined;
  const addons = current
    ? mine
        .filter((s) => s.parentSubscriptionId === current.id)
        .map((s) => ({ subscription: s, plan: getPlan(s.planId)! }))
    : [];
  const live = current && LIVE_STATUSES.includes(current.status);
  const entitlements = new Set<EntitlementKey>();
  if (live && basePlan) {
    basePlan.entitlements.forEach((e) => entitlements.add(e));
    addons.forEach((a) => a.plan.entitlements.forEach((e) => entitlements.add(e)));
  }
  return {
    base: current && basePlan ? { subscription: current, plan: basePlan } : null,
    addons,
    entitlements: [...entitlements],
    daysLeft: current
      ? Math.ceil((new Date(current.endsAt).getTime() - t.now.getTime()) / DAY)
      : null,
  };
}

export async function getMembership(userId: string) {
  return membershipFrom(await getTimeline(), userId);
}

/* Classroom access (preview lists only; the live classroom asks the API) ---- */

/** Same matrix as POST /classes/{id}/join (core `resolveStudentAccess`), for preview class lists. */
function studentAccess(
  membership: MembershipSummary,
  enrolled: boolean,
  mode: ClassroomMode,
): ClassroomAccess {
  if (!enrolled && membership.entitlements.includes("live.base"))
    return { allowed: false, reason: "NOT_ENROLLED", message: "You're not in this batch." };
  const access = resolveStudentAccess({ mode, entitlements: new Set(membership.entitlements) });
  return access.allowed
    ? access
    : { allowed: false, reason: access.reason, message: "Upgrade to join this class." };
}

/* Student ------------------------------------------------------------------- */

export interface StudentSessionView extends SessionView {
  access: ClassroomAccess;
}

export async function listStudentSessions(
  studentId: string,
  range: { days: number; pastDays?: number },
) {
  const t = await getTimeline();
  const membership = membershipFrom(t, studentId);
  const batchIds = new Set(activeEnrollments({ studentId }).map((e) => e.batchId));
  const from = t.now.getTime() - (range.pastDays ?? 0) * DAY;
  const to = t.now.getTime() + range.days * DAY;
  return t.sessions
    .filter((s) => batchIds.has(s.batchId))
    .filter((s) => new Date(s.endsAt).getTime() >= from && new Date(s.startsAt).getTime() <= to)
    .map((s): StudentSessionView => ({
      ...toSessionView(s),
      access: studentAccess(membership, true, s.mode),
    }));
}

export async function listStudentBatches(studentId: string) {
  const t = await getTimeline();
  return activeEnrollments({ studentId }).map((enrollment) => {
    const batch = getBatch(enrollment.batchId)!;
    const next = t.sessions.find(
      (s) => s.batchId === batch.id && s.status !== "cancelled" && new Date(s.endsAt) > t.now,
    );
    return {
      enrollment,
      batch,
      program: getProgram(batch.programSlug),
      instructor: getUser(batch.primaryInstructorId)!,
      nextSession: next ?? null,
    };
  });
}

function attendanceSummary(records: AttendanceRecord[]) {
  const counted = records.filter((r) => r.status !== "excused");
  const present = records.filter((r) => r.status === "present").length;
  const partial = records.filter((r) => r.status === "partial").length;
  const absent = records.filter((r) => r.status === "absent").length;
  const rate = counted.length ? ((present + partial * 0.5) / counted.length) * 100 : 0;
  return {
    total: records.length,
    present,
    partial,
    absent,
    excused: records.length - counted.length,
    rate,
  };
}

export async function getStudentAttendance(studentId: string) {
  const t = await getTimeline();
  const records = t.attendance
    .filter((r) => r.studentId === studentId)
    .map((r) => ({
      ...r,
      session: toSessionView(t.sessions.find((s) => s.id === r.classSessionId)!),
    }))
    .sort((a, b) => b.session.startsAt.localeCompare(a.session.startsAt));
  const byBatch = [...new Set(records.map((r) => r.session.batchId))].map((batchId) => ({
    batch: getBatch(batchId)!,
    ...attendanceSummary(records.filter((r) => r.session.batchId === batchId)),
  }));
  return { records, summary: attendanceSummary(records), byBatch };
}

export async function getStudentHome(studentId: string) {
  const t = await getTimeline();
  const [sessions, batches, attendance] = await Promise.all([
    listStudentSessions(studentId, { days: 7 }),
    listStudentBatches(studentId),
    getStudentAttendance(studentId),
  ]);
  const batchIds = new Set(batches.map((b) => b.batch.id));
  return {
    now: t.now,
    membership: membershipFrom(t, studentId),
    sessions: sessions.filter((s) => s.status !== "cancelled" && s.status !== "completed"),
    batches,
    attendance: attendance.summary,
    announcements: t.announcements
      .filter((a) => batchIds.has(a.batchId))
      .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
      .slice(0, 3)
      .map((a) => ({ ...a, batch: getBatch(a.batchId)!, author: getUser(a.authorId)! })),
    notifications: t.notifications.filter((n) => n.userId === studentId),
  };
}

export async function listMaterials(batchIds: string[]) {
  const t = await getTimeline();
  return t.materials
    .filter((m) => batchIds.includes(m.batchId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((m: Material) => ({ ...m, batch: getBatch(m.batchId)!, author: getUser(m.createdBy)! }));
}

/* Instructor ----------------------------------------------------------------- */

function batchesTaughtBy(userId: string) {
  return BATCHES.filter(
    (b) => b.primaryInstructorId === userId || b.assistantInstructorIds.includes(userId),
  );
}

export async function listInstructorSessions(
  userId: string,
  range: { days: number; pastDays?: number },
) {
  const t = await getTimeline();
  const ids = new Set(batchesTaughtBy(userId).map((b) => b.id));
  const from = t.now.getTime() - (range.pastDays ?? 0) * DAY;
  const to = t.now.getTime() + range.days * DAY;
  return t.sessions
    .filter((s) => ids.has(s.batchId))
    .filter((s) => new Date(s.endsAt).getTime() >= from && new Date(s.startsAt).getTime() <= to)
    .map((s) => ({
      ...toSessionView(s),
      attendance: attendanceSummary(t.attendance.filter((r) => r.classSessionId === s.id)),
      rosterSize: activeEnrollments({ batchId: s.batchId }).length,
    }));
}

export async function listInstructorBatches(userId: string) {
  const t = await getTimeline();
  return batchesTaughtBy(userId).map((batch) => {
    const sessions = t.sessions.filter((s) => s.batchId === batch.id);
    return {
      batch,
      program: getProgram(batch.programSlug),
      role: batch.primaryInstructorId === userId ? ("primary" as const) : ("assistant" as const),
      nextSession:
        sessions.find((s) => s.status !== "cancelled" && new Date(s.endsAt) > t.now) ?? null,
      attendance: attendanceSummary(
        t.attendance.filter((r) => sessions.some((s) => s.id === r.classSessionId)),
      ),
      pendingRequests: ENROLLMENTS.filter((e) => e.batchId === batch.id && e.status === "requested")
        .length,
    };
  });
}

export async function listInstructorStudents(userId: string) {
  const t = await getTimeline();
  const batches = batchesTaughtBy(userId);
  const byStudent = new Map<
    string,
    { student: StudentProfile; batches: Batch[]; statuses: string[] }
  >();
  for (const e of ENROLLMENTS.filter((e) => batches.some((b) => b.id === e.batchId))) {
    const entry = byStudent.get(e.studentId) ?? {
      student: getStudentProfile(e.studentId)!,
      batches: [],
      statuses: [],
    };
    entry.batches.push(getBatch(e.batchId)!);
    entry.statuses.push(e.status);
    byStudent.set(e.studentId, entry);
  }
  return [...byStudent.values()].map(({ student, batches: studentBatches, statuses }) => {
    const sessionIds = new Set(
      t.sessions.filter((s) => studentBatches.some((b) => b.id === s.batchId)).map((s) => s.id),
    );
    return {
      student,
      batches: studentBatches,
      enrollmentStatus: statuses.includes("active") ? "active" : (statuses[0] ?? "active"),
      membership: membershipFrom(t, student.id),
      attendance: attendanceSummary(
        t.attendance.filter((r) => r.studentId === student.id && sessionIds.has(r.classSessionId)),
      ),
    };
  });
}

export async function getSessionAttendance(sessionId: string) {
  const t = await getTimeline();
  const session = t.sessions.find((s) => s.id === sessionId);
  if (!session) return null;
  const roster = activeEnrollments({ batchId: session.batchId }).map((e) => {
    const student = getStudentProfile(e.studentId)!;
    const record = t.attendance.find(
      (r) => r.classSessionId === sessionId && r.studentId === student.id,
    );
    return { student, record: record ?? null };
  });
  return { session: toSessionView(session), roster };
}

export async function getInstructorHome(userId: string) {
  const t = await getTimeline();
  const [sessions, batches, students] = await Promise.all([
    listInstructorSessions(userId, { days: 7, pastDays: 7 }),
    listInstructorBatches(userId),
    listInstructorStudents(userId),
  ]);
  const ids = new Set(batches.map((b) => b.batch.id));
  return {
    now: t.now,
    sessions,
    batches,
    students,
    recentMessages: t.messages
      .filter((m) => ids.has(m.batchId) && m.authorId !== userId)
      .slice(-4)
      .reverse()
      .map((m) => ({ ...m, author: getUser(m.authorId)!, batch: getBatch(m.batchId)! })),
  };
}

/* Admin ------------------------------------------------------------------------ */

function monthKey(iso: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
  }).format(new Date(iso));
}

function lastMonths(now: Date, count: number) {
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getTime());
    d.setUTCDate(15);
    d.setUTCMonth(d.getUTCMonth() - (count - 1 - i));
    const iso = d.toISOString();
    return {
      key: monthKey(iso),
      label: new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "Asia/Kolkata" }).format(
        d,
      ),
    };
  });
}

export async function getAdminReports() {
  const t = await getTimeline();
  const months = lastMonths(t.now, 6);
  const newStudentsByMonth = months.map((m) => ({
    label: m.label,
    value: STUDENTS.filter((s) => monthKey(s.joinedAt) === m.key).length,
  }));
  const attendanceByBatch = BATCHES.filter((b) => b.status === "active").map((batch) => {
    const ids = new Set(t.sessions.filter((s) => s.batchId === batch.id).map((s) => s.id));
    return { batch, ...attendanceSummary(t.attendance.filter((r) => ids.has(r.classSessionId))) };
  });
  const completed = t.sessions.filter((s) => s.status === "completed");
  return {
    now: t.now,
    newStudentsByMonth,
    attendanceByBatch,
    sessionsDelivered: completed.length,
    cancelledSessions: t.sessions.filter(
      (s) => s.status === "cancelled" && new Date(s.startsAt) <= t.now,
    ).length,
    overallAttendance: attendanceSummary(t.attendance),
  };
}

export async function getAdminOverview() {
  const t = await getTimeline();
  const upcoming = t.sessions
    .filter((s) => s.status !== "cancelled" && new Date(s.endsAt) > t.now)
    .slice(0, 6)
    .map(toSessionView);
  return {
    now: t.now,
    upcoming,
    pendingRequests: ENROLLMENTS.filter((e) => e.status === "requested").length,
  };
}

export function listUsers(): UserSummary[] {
  return ALL_USERS;
}

export async function listStudentsAdmin() {
  const t = await getTimeline();
  return STUDENTS.map((student) => ({
    student,
    membership: membershipFrom(t, student.id),
    batchCount: activeEnrollments({ studentId: student.id }).length,
    attendance: attendanceSummary(t.attendance.filter((r) => r.studentId === student.id)),
  }));
}

export async function listInstructorsAdmin() {
  const t = await getTimeline();
  return INSTRUCTOR_PROFILES.map((profile) => {
    const user = getUser(profile.userId)!;
    const batches = batchesTaughtBy(user.id).filter((b) => b.status !== "archived");
    const ids = new Set(batches.map((b) => b.id));
    return {
      profile,
      user,
      batchCount: batches.length,
      studentCount: new Set(
        ENROLLMENTS.filter((e) => ids.has(e.batchId) && e.status === "active").map(
          (e) => e.studentId,
        ),
      ).size,
      sessionsLast30Days: t.sessions.filter(
        (s) =>
          ids.has(s.batchId) &&
          s.status === "completed" &&
          t.now.getTime() - new Date(s.startsAt).getTime() <= 30 * DAY,
      ).length,
    };
  });
}
