import type {
  BatchAttendance,
  BatchAttendanceQuery,
  BatchHistoryQuery,
  BatchMember,
  BatchSchedule,
  BatchSession,
  BatchSummary,
  BatchViewerRole,
  CreateBatchRequest,
  CreateScheduleRequest,
  EndScheduleRequest,
  ListBatchMembersQuery,
  ListBatchesQuery,
  ListSessionsQuery,
  SetBatchInstructorsRequest,
  UpdateBatchRequest,
} from "@repo/contracts";
import {
  createBatchRequestSchema,
  createScheduleRequestSchema,
  setBatchInstructorsRequestSchema,
} from "@repo/contracts";
import {
  attendanceRecords,
  auditLogs,
  batchMembers,
  batches,
  classSchedules,
  classSessions,
  notifications,
  users,
  type Database,
  type DbExecutor,
} from "@repo/db";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { requireActor, requirePermission, type Actor, type RequestMeta } from "../auth/context";
import { AppError, isUniqueViolation } from "../errors";
import { forbidden, loadBatchAccess, requireAdmin, requireStaff, type BatchRow } from "./access";
import { recordAudit } from "./audit";
import { activeBaseSubscriptionHolders } from "./entitlements";
import { decodeCursor, encodeCursor, escapeLike } from "./pagination";
import { addDays, localDate, weekdayOf, zonedTimeToUtc } from "./time";

/** Sessions are generated this many days ahead (a cron job keeps the window rolling). */
export const SESSION_WINDOW_DAYS = 28;

const DAY_MS = 86_400_000;

type ScheduleRow = typeof classSchedules.$inferSelect;
type SessionRow = typeof classSessions.$inferSelect;

const iso = (d: Date) => d.toISOString();

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 50) || "batch"
  );
}

function toSchedule(row: ScheduleRow): BatchSchedule {
  return {
    id: row.id,
    weekdays: [...row.weekdays].sort((a, b) => a - b),
    startTime: row.startTime.slice(0, 5),
    durationMinutes: row.durationMinutes,
    mode: row.mode,
    validFrom: row.validFrom,
    validUntil: row.validUntil,
  };
}

function toSession(row: SessionRow, names: Map<string, string>): BatchSession {
  return {
    id: row.id,
    batchId: row.batchId,
    title: row.title,
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    mode: row.mode,
    status: row.status,
    instructor: row.instructorId
      ? { id: row.instructorId, name: names.get(row.instructorId) ?? "Instructor" }
      : null,
    cancelledReason: row.cancelledReason,
  };
}

async function userNames(db: DbExecutor, ids: (string | null)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (unique.length === 0) return new Map();
  const rows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(inArray(users.id, unique));
  return new Map(rows.map((r) => [r.id, r.name]));
}

/** Builds batch summaries with a fixed number of queries, whatever the batch count. */
async function summarize(
  db: DbExecutor,
  rows: BatchRow[],
  roles: Map<string, BatchViewerRole>,
  now: Date,
): Promise<BatchSummary[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((b) => b.id);
  const today = localDate(now, "UTC");
  const [members, schedules, upcoming] = await Promise.all([
    db
      .select({
        batchId: batchMembers.batchId,
        userId: batchMembers.userId,
        memberRole: batchMembers.memberRole,
        name: users.name,
      })
      .from(batchMembers)
      .innerJoin(users, eq(users.id, batchMembers.userId))
      .where(and(inArray(batchMembers.batchId, ids), eq(batchMembers.status, "active"))),
    db
      .select()
      .from(classSchedules)
      .where(
        and(
          inArray(classSchedules.batchId, ids),
          or(isNull(classSchedules.validUntil), gte(classSchedules.validUntil, addDays(today, -1))),
        ),
      )
      .orderBy(asc(classSchedules.createdAt)),
    db
      .selectDistinctOn([classSessions.batchId])
      .from(classSessions)
      .where(
        and(
          inArray(classSessions.batchId, ids),
          gt(classSessions.endsAt, now),
          inArray(classSessions.status, ["scheduled", "live"]),
        ),
      )
      .orderBy(classSessions.batchId, asc(classSessions.startsAt)),
  ]);
  const names = await userNames(
    db,
    upcoming.map((s) => s.instructorId),
  );
  return rows.map((b) => {
    const mine = members.filter((m) => m.batchId === b.id);
    const primary = mine.find((m) => m.memberRole === "primary_instructor");
    const next = upcoming.find((s) => s.batchId === b.id);
    return {
      id: b.id,
      name: b.name,
      slug: b.slug,
      description: b.description,
      level: b.level,
      timeZone: b.timeZone,
      capacity: b.capacity,
      activeStudents: mine.filter((m) => m.memberRole === "student").length,
      defaultMode: b.defaultMode,
      status: b.status,
      postingMode: b.postingMode,
      startsOn: b.startsOn,
      primaryInstructor: primary ? { id: primary.userId, name: primary.name } : null,
      assistantInstructors: mine
        .filter((m) => m.memberRole === "assistant_instructor")
        .map((m) => ({ id: m.userId, name: m.name })),
      schedules: schedules.filter((s) => s.batchId === b.id).map(toSchedule),
      nextSession: next ? toSession(next, names) : null,
      viewerRole: roles.get(b.id) ?? "admin",
      createdAt: iso(b.createdAt),
    };
  });
}

async function countActiveStudents(db: DbExecutor, batchId: string): Promise<number> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(batchMembers)
    .where(
      and(
        eq(batchMembers.batchId, batchId),
        eq(batchMembers.memberRole, "student"),
        eq(batchMembers.status, "active"),
      ),
    );
  return row?.count ?? 0;
}

async function primaryInstructorId(db: DbExecutor, batchId: string): Promise<string | null> {
  const [row] = await db
    .select({ userId: batchMembers.userId })
    .from(batchMembers)
    .where(
      and(
        eq(batchMembers.batchId, batchId),
        eq(batchMembers.memberRole, "primary_instructor"),
        eq(batchMembers.status, "active"),
      ),
    );
  return row?.userId ?? null;
}

/**
 * Creates the sessions of one schedule rule for the next SESSION_WINDOW_DAYS days. Idempotent:
 * the unique (schedule_id, starts_at) index skips sessions that already exist, including ones
 * that were cancelled or rescheduled by hand.
 */
async function generateForSchedule(
  db: DbExecutor,
  batch: BatchRow,
  schedule: ScheduleRow,
  now: Date,
): Promise<number> {
  if (batch.status === "archived") return 0;
  const today = localDate(now, batch.timeZone);
  const first = schedule.validFrom > today ? schedule.validFrom : today;
  const windowEnd = addDays(today, SESSION_WINDOW_DAYS);
  const last =
    schedule.validUntil && schedule.validUntil < windowEnd ? schedule.validUntil : windowEnd;
  const instructorId = await primaryInstructorId(db, batch.id);
  const values: (typeof classSessions.$inferInsert)[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    if (!schedule.weekdays.includes(weekdayOf(date))) continue;
    const startsAt = zonedTimeToUtc(date, schedule.startTime.slice(0, 5), batch.timeZone);
    if (startsAt <= now) continue;
    values.push({
      batchId: batch.id,
      scheduleId: schedule.id,
      instructorId,
      title: batch.name,
      startsAt,
      endsAt: new Date(startsAt.getTime() + schedule.durationMinutes * 60_000),
      mode: schedule.mode,
    });
  }
  if (values.length === 0) return 0;
  const inserted = await db
    .insert(classSessions)
    .values(values)
    .onConflictDoNothing()
    .returning({ id: classSessions.id });
  return inserted.length;
}

async function cancelFutureSessions(
  db: DbExecutor,
  where: SQL,
  reason: string,
  now: Date,
): Promise<number> {
  const rows = await db
    .update(classSessions)
    .set({ status: "cancelled", cancelledReason: reason })
    .where(and(where, eq(classSessions.status, "scheduled"), gt(classSessions.startsAt, now)))
    .returning({ id: classSessions.id });
  return rows.length;
}

async function notify(
  db: DbExecutor,
  userIds: string[],
  entry: { title: string; body: string; batchId: string },
) {
  if (userIds.length === 0) return;
  await db.insert(notifications).values(
    userIds.map((userId) => ({
      userId,
      category: "batch" as const,
      title: entry.title,
      body: entry.body,
      data: { batchId: entry.batchId },
    })),
  );
}

export function createBatchService(deps: { db: Database; now?: () => Date }) {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());

  async function summaryFor(actor: Actor, batchId: string): Promise<BatchSummary> {
    const access = await loadBatchAccess(db, actor, batchId);
    const [summary] = await summarize(
      db,
      [access.batch],
      new Map([[batchId, access.viewerRole]]),
      clock(),
    );
    return summary!;
  }

  async function listMembers(
    actorOrNull: Actor | null,
    batchId: string,
    query: ListBatchMembersQuery,
  ): Promise<BatchMember[]> {
    const actor = requireActor(actorOrNull);
    const access = await loadBatchAccess(db, actor, batchId);
    if (query.status === "all" && !access.isStaff) throw forbidden();
    const rows = await db
      .select({ member: batchMembers, name: users.name, email: users.email })
      .from(batchMembers)
      .innerJoin(users, eq(users.id, batchMembers.userId))
      .where(
        and(
          eq(batchMembers.batchId, batchId),
          query.status === "active" ? eq(batchMembers.status, "active") : undefined,
        ),
      )
      .orderBy(
        sql`case ${batchMembers.memberRole} when 'primary_instructor' then 0 when 'assistant_instructor' then 1 else 2 end`,
        asc(users.name),
        desc(batchMembers.createdAt),
      );
    const subscribed = access.isStaff
      ? await activeBaseSubscriptionHolders(
          db,
          rows.filter((r) => r.member.memberRole === "student").map((r) => r.member.userId),
          clock(),
        )
      : new Set<string>();
    return rows.map(({ member, name, email }) => ({
      membershipId: member.id,
      userId: member.userId,
      name,
      email: access.isStaff ? email : null,
      memberRole: member.memberRole,
      status: member.status,
      joinedAt: member.joinedAt ? iso(member.joinedAt) : null,
      leftAt: member.leftAt ? iso(member.leftAt) : null,
      mutedUntil: member.mutedUntil && member.mutedUntil > clock() ? iso(member.mutedUntil) : null,
      subscriptionActive:
        access.isStaff && member.memberRole === "student" ? subscribed.has(member.userId) : null,
    }));
  }

  return {
    /** Admins: every batch. Instructors: assigned batches. Students: enrolled batches. */
    async list(actorOrNull: Actor | null, query: ListBatchesQuery) {
      const actor = requireActor(actorOrNull);
      const filters: SQL[] = [];
      const roles = new Map<string, BatchViewerRole>();
      if (actor.role !== "super_admin") {
        requirePermission(
          actor,
          actor.role === "instructor" ? "batches.read_assigned" : "batches.read_enrolled",
        );
        const memberships = await db
          .select({ batchId: batchMembers.batchId, memberRole: batchMembers.memberRole })
          .from(batchMembers)
          .where(and(eq(batchMembers.userId, actor.userId), eq(batchMembers.status, "active")));
        const allowed = memberships.filter((m) =>
          actor.role === "student" ? m.memberRole === "student" : m.memberRole !== "student",
        );
        if (allowed.length === 0) return { data: [], page: { nextCursor: null } };
        for (const m of allowed)
          roles.set(m.batchId, actor.role === "student" ? "student" : "instructor");
        filters.push(inArray(batches.id, [...roles.keys()]));
      }
      if (query.status) filters.push(eq(batches.status, query.status));
      if (query.q) filters.push(ilike(batches.name, `%${escapeLike(query.q)}%`));
      const cursor = decodeCursor(query.cursor);
      if (cursor) {
        filters.push(
          or(
            lt(batches.createdAt, cursor.createdAt),
            and(eq(batches.createdAt, cursor.createdAt), lt(batches.id, cursor.id)),
          )!,
        );
      }
      const rows = await db
        .select()
        .from(batches)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(batches.createdAt), desc(batches.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: await summarize(db, page, roles, clock()),
        page: {
          nextCursor:
            rows.length > query.limit && last
              ? encodeCursor({ createdAt: last.createdAt, id: last.id })
              : null,
        },
      };
    },

    get: summaryFor,

    async create(actorOrNull: Actor | null, rawInput: CreateBatchRequest, meta: RequestMeta) {
      const actor = requirePermission(actorOrNull, "batches.manage");
      const input = createBatchRequestSchema.parse(rawInput);
      const base = input.slug ?? slugify(input.name);
      const id = await db.transaction(async (tx) => {
        let slug = base;
        for (let attempt = 0; ; attempt++) {
          const [taken] = await tx
            .select({ id: batches.id })
            .from(batches)
            .where(eq(batches.slug, slug));
          if (!taken) break;
          if (input.slug) throw new AppError("CONFLICT", "That batch address is already in use.");
          slug = `${base}-${attempt + 2}`;
        }
        const [row] = await tx
          .insert(batches)
          .values({
            name: input.name,
            slug,
            description: input.description,
            level: input.level,
            timeZone: input.timeZone,
            capacity: input.capacity,
            defaultMode: input.defaultMode,
            status: input.status,
            startsOn: input.startsOn,
            postingMode: input.postingMode,
            createdBy: actor.userId,
          })
          .returning();
        await recordAudit(tx, {
          actor,
          action: "batch.created",
          entityType: "batch",
          entityId: row!.id,
          after: { ...input, slug },
          meta,
        });
        return row!.id;
      });
      return summaryFor(actor, id);
    },

    async update(
      actorOrNull: Actor | null,
      batchId: string,
      input: UpdateBatchRequest,
      meta: RequestMeta,
    ) {
      const actor = requireActor(actorOrNull);
      await db.transaction(async (tx) => {
        const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
        const instructorFields = new Set(["description", "postingMode"]);
        if (access.viewerRole !== "admin") {
          requireStaff(actor, access, "messages.moderate");
          if (Object.keys(input).some((k) => !instructorFields.has(k))) {
            throw forbidden("Only an admin can change these batch settings.");
          }
        }
        const { batch } = access;
        if (input.capacity !== undefined && input.capacity !== batch.capacity) {
          const active = await countActiveStudents(tx, batchId);
          if (input.capacity < active) {
            throw new AppError(
              "BUSINESS_RULE_VIOLATION",
              `Capacity can't be lower than the ${active} students already enrolled.`,
            );
          }
        }
        const changed = Object.fromEntries(
          Object.entries(input).filter(([k, v]) => (batch as Record<string, unknown>)[k] !== v),
        ) as UpdateBatchRequest;
        if (Object.keys(changed).length === 0) return;
        await tx.update(batches).set(changed).where(eq(batches.id, batchId));
        const now = clock();
        if (changed.status === "archived") {
          await cancelFutureSessions(tx, eq(classSessions.batchId, batchId), "Batch archived", now);
        }
        if (changed.status && changed.status !== "archived" && batch.status === "archived") {
          const updated = { ...batch, ...changed } as BatchRow;
          const rules = await tx
            .select()
            .from(classSchedules)
            .where(eq(classSchedules.batchId, batchId));
          for (const rule of rules) await generateForSchedule(tx, updated, rule, now);
        }
        const before = Object.fromEntries(
          Object.keys(changed).map((k) => [k, (batch as Record<string, unknown>)[k]]),
        );
        await recordAudit(tx, {
          actor,
          action: changed.status ? "batch.status_changed" : "batch.updated",
          entityType: "batch",
          entityId: batchId,
          before,
          after: changed,
          meta,
        });
      });
      return summaryFor(actor, batchId);
    },

    /** Replaces the instructor line-up. Future sessions move to the new primary instructor. */
    async setInstructors(
      actorOrNull: Actor | null,
      batchId: string,
      rawInput: SetBatchInstructorsRequest,
      meta: RequestMeta,
    ) {
      const actor = requirePermission(actorOrNull, "batches.manage");
      const input = setBatchInstructorsRequestSchema.parse(rawInput);
      await db.transaction(async (tx) => {
        const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
        requireAdmin(actor, access);
        if (access.batch.status === "archived") {
          throw new AppError(
            "BUSINESS_RULE_VIOLATION",
            "Reopen the batch before changing instructors.",
          );
        }
        const wanted = new Map<string, "primary_instructor" | "assistant_instructor">([
          [input.primaryInstructorId, "primary_instructor"],
          ...input.assistantInstructorIds.map(
            (id) => [id, "assistant_instructor"] as [string, "assistant_instructor"],
          ),
        ]);
        const people = await tx
          .select({ id: users.id, role: users.role, status: users.status, name: users.name })
          .from(users)
          .where(inArray(users.id, [...wanted.keys()]));
        for (const id of wanted.keys()) {
          const person = people.find((p) => p.id === id);
          if (!person || person.role !== "instructor" || person.status !== "active") {
            throw new AppError("VALIDATION_FAILED", "Choose active instructor accounts.", {
              details: { instructors: ["Each person must be an active instructor."] },
            });
          }
        }
        const current = await tx
          .select()
          .from(batchMembers)
          .where(
            and(
              eq(batchMembers.batchId, batchId),
              eq(batchMembers.status, "active"),
              ne(batchMembers.memberRole, "student"),
            ),
          );
        const now = clock();
        // Removals and demotions first, so the one-primary index never sees two primaries.
        for (const member of current) {
          const role = wanted.get(member.userId);
          if (!role) {
            await tx
              .update(batchMembers)
              .set({ status: "removed", leftAt: now })
              .where(eq(batchMembers.id, member.id));
          } else if (member.memberRole === "primary_instructor" && role !== member.memberRole) {
            await tx
              .update(batchMembers)
              .set({ memberRole: role })
              .where(eq(batchMembers.id, member.id));
          }
        }
        for (const [userId, role] of wanted) {
          const existing = current.find((m) => m.userId === userId);
          if (existing && existing.memberRole !== role && role === "primary_instructor") {
            await tx
              .update(batchMembers)
              .set({ memberRole: role })
              .where(eq(batchMembers.id, existing.id));
          } else if (!existing) {
            const [studentMembership] = await tx
              .select({ id: batchMembers.id })
              .from(batchMembers)
              .where(
                and(
                  eq(batchMembers.batchId, batchId),
                  eq(batchMembers.userId, userId),
                  inArray(batchMembers.status, ["active", "requested"]),
                ),
              );
            if (studentMembership) {
              throw new AppError("CONFLICT", "That person already belongs to this batch.");
            }
            await tx.insert(batchMembers).values({
              batchId,
              userId,
              memberRole: role,
              addedBy: actor.userId,
              joinedAt: now,
            });
          }
        }
        await tx
          .update(classSessions)
          .set({ instructorId: input.primaryInstructorId })
          .where(
            and(
              eq(classSessions.batchId, batchId),
              eq(classSessions.status, "scheduled"),
              gt(classSessions.startsAt, now),
            ),
          );
        const added = [...wanted.keys()].filter((id) => !current.some((m) => m.userId === id));
        await notify(tx, added, {
          title: `You're teaching ${access.batch.name}`,
          body: "An admin added you to this batch.",
          batchId,
        });
        await recordAudit(tx, {
          actor,
          action: "batch.instructors_changed",
          entityType: "batch",
          entityId: batchId,
          before: current.map((m) => ({ userId: m.userId, role: m.memberRole })),
          after: [...wanted].map(([userId, role]) => ({
            userId,
            role,
            name: people.find((p) => p.id === userId)?.name,
          })),
          meta,
        });
      });
      return summaryFor(actor, batchId);
    },

    members: listMembers,

    /** Adds a student. Capacity is checked under a row lock, so two enrolments can't overfill. */
    async enroll(actorOrNull: Actor | null, batchId: string, studentId: string, meta: RequestMeta) {
      const actor = requireActor(actorOrNull);
      try {
        await db.transaction(async (tx) => {
          const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
          requireStaff(actor, access, "batch_members.manage_assigned");
          const { batch } = access;
          if (batch.status === "archived") {
            throw new AppError("BUSINESS_RULE_VIOLATION", "This batch is archived.");
          }
          const [student] = await tx
            .select({ id: users.id, role: users.role, status: users.status, name: users.name })
            .from(users)
            .where(eq(users.id, studentId));
          if (!student || student.role !== "student") {
            throw new AppError("NOT_FOUND", "Student not found.");
          }
          if (student.status !== "active") {
            throw new AppError("BUSINESS_RULE_VIOLATION", "This student's account isn't active.");
          }
          const [existing] = await tx
            .select({ id: batchMembers.id, status: batchMembers.status })
            .from(batchMembers)
            .where(
              and(
                eq(batchMembers.batchId, batchId),
                eq(batchMembers.userId, studentId),
                inArray(batchMembers.status, ["active", "requested"]),
              ),
            );
          if (existing?.status === "active") {
            throw new AppError("CONFLICT", "This student is already in the batch.");
          }
          const active = await countActiveStudents(tx, batchId);
          if (active >= batch.capacity) {
            throw new AppError("BUSINESS_RULE_VIOLATION", "This batch is full.");
          }
          const now = clock();
          if (existing) {
            await tx
              .update(batchMembers)
              .set({ status: "active", joinedAt: now, addedBy: actor.userId })
              .where(eq(batchMembers.id, existing.id));
          } else {
            await tx.insert(batchMembers).values({
              batchId,
              userId: studentId,
              memberRole: "student",
              addedBy: actor.userId,
              joinedAt: now,
            });
          }
          await notify(tx, [studentId], {
            title: `Welcome to ${batch.name}`,
            body: "You've been added to this batch and its group.",
            batchId,
          });
          await recordAudit(tx, {
            actor,
            action: "batch.student_enrolled",
            entityType: "batch",
            entityId: batchId,
            after: { studentId, name: student.name },
            meta,
          });
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new AppError("CONFLICT", "This student is already in the batch.");
        }
        throw error;
      }
      const current = await listMembers(actor, batchId, { status: "active" });
      return current.find((m) => m.userId === studentId)!;
    },

    /** Removes a student (the membership row is kept as history; group history stays). */
    async removeStudent(
      actorOrNull: Actor | null,
      batchId: string,
      studentId: string,
      meta: RequestMeta,
    ) {
      const actor = requireActor(actorOrNull);
      await db.transaction(async (tx) => {
        const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
        requireStaff(actor, access, "batch_members.manage_assigned");
        const [membership] = await tx
          .select({ id: batchMembers.id, name: users.name })
          .from(batchMembers)
          .innerJoin(users, eq(users.id, batchMembers.userId))
          .where(
            and(
              eq(batchMembers.batchId, batchId),
              eq(batchMembers.userId, studentId),
              eq(batchMembers.memberRole, "student"),
              eq(batchMembers.status, "active"),
            ),
          );
        if (!membership) throw new AppError("NOT_FOUND", "This student isn't in the batch.");
        await tx
          .update(batchMembers)
          .set({ status: "removed", leftAt: clock() })
          .where(eq(batchMembers.id, membership.id));
        await notify(tx, [studentId], {
          title: `You've left ${access.batch.name}`,
          body: "You were removed from this batch. Contact support if this looks wrong.",
          batchId,
        });
        await recordAudit(tx, {
          actor,
          action: "batch.student_removed",
          entityType: "batch",
          entityId: batchId,
          before: { studentId, name: membership.name },
          meta,
        });
      });
    },

    async schedules(actorOrNull: Actor | null, batchId: string): Promise<BatchSchedule[]> {
      await loadBatchAccess(db, actorOrNull, batchId);
      const rows = await db
        .select()
        .from(classSchedules)
        .where(eq(classSchedules.batchId, batchId))
        .orderBy(desc(classSchedules.createdAt));
      return rows.map(toSchedule);
    },

    async createSchedule(
      actorOrNull: Actor | null,
      batchId: string,
      rawInput: CreateScheduleRequest,
      meta: RequestMeta,
    ) {
      const actor = requireActor(actorOrNull);
      const input = createScheduleRequestSchema.parse(rawInput);
      return db.transaction(async (tx) => {
        const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
        requireStaff(actor, access, "classes.manage_assigned");
        if (access.batch.status === "archived") {
          throw new AppError("BUSINESS_RULE_VIOLATION", "This batch is archived.");
        }
        const [rule] = await tx
          .insert(classSchedules)
          .values({
            batchId,
            weekdays: input.weekdays,
            startTime: `${input.startTime}:00`,
            durationMinutes: input.durationMinutes,
            mode: input.mode ?? access.batch.defaultMode,
            validFrom: input.validFrom,
            validUntil: input.validUntil,
          })
          .returning();
        const generated = await generateForSchedule(tx, access.batch, rule!, clock());
        await recordAudit(tx, {
          actor,
          action: "batch.schedule_added",
          entityType: "batch",
          entityId: batchId,
          after: { scheduleId: rule!.id, ...input, sessionsGenerated: generated },
          meta,
        });
        return toSchedule(rule!);
      });
    },

    /** Ends a rule on `validUntil`; its later scheduled sessions are cancelled. */
    async endSchedule(
      actorOrNull: Actor | null,
      batchId: string,
      scheduleId: string,
      input: EndScheduleRequest,
      meta: RequestMeta,
    ) {
      const actor = requireActor(actorOrNull);
      return db.transaction(async (tx) => {
        const access = await loadBatchAccess(tx, actor, batchId, { lock: true });
        requireStaff(actor, access, "classes.manage_assigned");
        const [rule] = await tx
          .select()
          .from(classSchedules)
          .where(and(eq(classSchedules.id, scheduleId), eq(classSchedules.batchId, batchId)));
        if (!rule) throw new AppError("NOT_FOUND", "Schedule not found.");
        if (input.validUntil < rule.validFrom) {
          throw new AppError("VALIDATION_FAILED", "The end date is before the schedule starts.", {
            details: { validUntil: ["Must be on or after the start date"] },
          });
        }
        const [updated] = await tx
          .update(classSchedules)
          .set({ validUntil: input.validUntil })
          .where(eq(classSchedules.id, scheduleId))
          .returning();
        const cutoff = zonedTimeToUtc(addDays(input.validUntil, 1), "00:00", access.batch.timeZone);
        const cancelled = await cancelFutureSessions(
          tx,
          and(eq(classSessions.scheduleId, scheduleId), gte(classSessions.startsAt, cutoff))!,
          "Schedule ended",
          clock(),
        );
        await recordAudit(tx, {
          actor,
          action: "batch.schedule_ended",
          entityType: "batch",
          entityId: batchId,
          before: { scheduleId, validUntil: rule.validUntil },
          after: { scheduleId, validUntil: input.validUntil, sessionsCancelled: cancelled },
          meta,
        });
        return toSchedule(updated!);
      });
    },

    async sessions(
      actorOrNull: Actor | null,
      batchId: string,
      query: ListSessionsQuery,
    ): Promise<BatchSession[]> {
      await loadBatchAccess(db, actorOrNull, batchId);
      const now = clock();
      const from = query.from ? new Date(query.from) : new Date(now.getTime() - DAY_MS);
      const to = query.to
        ? new Date(query.to)
        : new Date(now.getTime() + SESSION_WINDOW_DAYS * DAY_MS);
      if (to.getTime() - from.getTime() > 92 * DAY_MS) {
        throw new AppError("VALIDATION_FAILED", "Ask for at most 92 days at a time.");
      }
      const rows = await db
        .select()
        .from(classSessions)
        .where(
          and(
            eq(classSessions.batchId, batchId),
            gte(classSessions.startsAt, from),
            lt(classSessions.startsAt, to),
          ),
        )
        .orderBy(asc(classSessions.startsAt))
        .limit(500);
      const names = await userNames(
        db,
        rows.map((r) => r.instructorId),
      );
      return rows.map((r) => toSession(r, names));
    },

    async attendance(
      actorOrNull: Actor | null,
      batchId: string,
      query: BatchAttendanceQuery,
    ): Promise<BatchAttendance> {
      const actor = requireActor(actorOrNull);
      const access = await loadBatchAccess(db, actor, batchId);
      if (access.viewerRole !== "admin") requireStaff(actor, access, "attendance.manage_assigned");
      const to = clock();
      const from = new Date(to.getTime() - query.days * DAY_MS);
      const sessionRows = await db
        .select()
        .from(classSessions)
        .where(
          and(
            eq(classSessions.batchId, batchId),
            gte(classSessions.startsAt, from),
            lte(classSessions.startsAt, to),
            ne(classSessions.status, "cancelled"),
          ),
        )
        .orderBy(desc(classSessions.startsAt));
      const records = sessionRows.length
        ? await db
            .select({
              sessionId: attendanceRecords.classSessionId,
              studentId: attendanceRecords.studentId,
              status: attendanceRecords.status,
            })
            .from(attendanceRecords)
            .where(
              inArray(
                attendanceRecords.classSessionId,
                sessionRows.map((s) => s.id),
              ),
            )
        : [];
      const roster = await db
        .select({ userId: batchMembers.userId, name: users.name })
        .from(batchMembers)
        .innerJoin(users, eq(users.id, batchMembers.userId))
        .where(
          and(
            eq(batchMembers.batchId, batchId),
            eq(batchMembers.memberRole, "student"),
            eq(batchMembers.status, "active"),
          ),
        );
      const extra = await userNames(
        db,
        records.map((r) => r.studentId).filter((id) => !roster.some((m) => m.userId === id)),
      );
      const people = [...roster, ...[...extra].map(([userId, name]) => ({ userId, name }))].sort(
        (a, b) => a.name.localeCompare(b.name),
      );
      const emptyCounts = () => ({ present: 0, partial: 0, absent: 0, excused: 0 });
      return {
        from: iso(from),
        to: iso(to),
        sessions: sessionRows.map((s) => {
          const counts = emptyCounts();
          const mine = records.filter((r) => r.sessionId === s.id);
          for (const r of mine) counts[r.status]++;
          return {
            id: s.id,
            title: s.title,
            startsAt: iso(s.startsAt),
            status: s.status,
            counts,
            recorded: mine.length,
          };
        }),
        students: people.map((p) => {
          const counts = emptyCounts();
          const mine = records.filter((r) => r.studentId === p.userId);
          for (const r of mine) counts[r.status]++;
          return {
            userId: p.userId,
            name: p.name,
            counts,
            sessions: mine.length,
            rate: mine.length ? (counts.present + counts.partial) / mine.length : null,
          };
        }),
      };
    },

    /** Audit entries for the batch (creation, settings, instructors, enrolments, schedules). */
    async history(actorOrNull: Actor | null, batchId: string, query: BatchHistoryQuery) {
      const actor = requireActor(actorOrNull);
      const access = await loadBatchAccess(db, actor, batchId);
      if (!access.isStaff) throw forbidden();
      const cursor = decodeCursor(query.cursor);
      const rows = await db
        .select({ entry: auditLogs, actorName: users.name })
        .from(auditLogs)
        .leftJoin(users, eq(users.id, auditLogs.actorId))
        .where(
          and(
            eq(auditLogs.entityType, "batch"),
            eq(auditLogs.entityId, batchId),
            cursor
              ? or(
                  lt(auditLogs.createdAt, cursor.createdAt),
                  and(eq(auditLogs.createdAt, cursor.createdAt), lt(auditLogs.id, cursor.id)),
                )
              : undefined,
          ),
        )
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1)?.entry;
      return {
        data: page.map(({ entry, actorName }) => ({
          id: entry.id,
          action: entry.action,
          actor: entry.actorId ? { id: entry.actorId, name: actorName ?? "Unknown" } : null,
          before: entry.before,
          after: entry.after,
          createdAt: iso(entry.createdAt),
        })),
        page: {
          nextCursor:
            rows.length > query.limit && last
              ? encodeCursor({ createdAt: last.createdAt, id: last.id })
              : null,
        },
      };
    },

    /** Cron: keeps every open batch's sessions generated SESSION_WINDOW_DAYS ahead. */
    async generateUpcomingSessions(): Promise<{ batches: number; sessions: number }> {
      const now = clock();
      const today = localDate(now, "UTC");
      const rows = await db
        .select({ batch: batches, schedule: classSchedules })
        .from(classSchedules)
        .innerJoin(batches, eq(batches.id, classSchedules.batchId))
        .where(
          and(
            ne(batches.status, "archived"),
            or(
              isNull(classSchedules.validUntil),
              gte(classSchedules.validUntil, addDays(today, -1)),
            ),
          ),
        );
      let sessions = 0;
      for (const { batch, schedule } of rows) {
        sessions += await generateForSchedule(db, batch, schedule, now);
      }
      return { batches: new Set(rows.map((r) => r.batch.id)).size, sessions };
    },
  };
}

export type BatchService = ReturnType<typeof createBatchService>;
