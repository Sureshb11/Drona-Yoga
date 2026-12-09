import { auditLogs, batches, classSessions, notifications, users } from "@repo/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { isAppError } from "../errors";
import { seedEmail } from "../seed/development";
import { createSeededTestCore, meta } from "../testing/harness";

// Batch management against a migrated database with the development seed:
// Morning Hatha Flow: Meera (primary), students Ananya, Rahul, Kavya, Vikram.
// Evening Vinyasa: Arjun (primary), students Kavya, Vikram, Sneha, Imran.

type Seeded = Awaited<ReturnType<typeof createSeededTestCore>>;
let t: Seeded;
let morning: string;
let evening: string;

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

beforeAll(async () => {
  t = await createSeededTestCore();
  morning = await batchId("morning-hatha-flow");
  evening = await batchId("evening-vinyasa");
}, 60_000);

describe("visibility", () => {
  it("scopes the batch list by role", async () => {
    const names = async (local: string) =>
      (await t.core.batches.list(await t.as(local), { limit: 50 })).data.map((b) => b.name).sort();
    expect(await names("admin")).toEqual(["Evening Vinyasa", "Morning Hatha Flow"]);
    expect(await names("meera.iyer")).toEqual(["Morning Hatha Flow"]);
    expect(await names("arjun.menon")).toEqual(["Evening Vinyasa"]);
    expect(await names("ananya.rao")).toEqual(["Morning Hatha Flow"]);
    expect(await names("kavya.nair")).toEqual(["Evening Vinyasa", "Morning Hatha Flow"]);
    expect(await names("imran.khan")).toEqual(["Evening Vinyasa"]);
  });

  it("hides batches from non-members with NOT_FOUND", async () => {
    expect(await code(t.core.batches.get(await t.as("ananya.rao"), evening))).toBe("NOT_FOUND");
    expect(await code(t.core.batches.get(await t.as("arjun.menon"), morning))).toBe("NOT_FOUND");
    const summary = await t.core.batches.get(await t.as("ananya.rao"), morning);
    expect(summary.viewerRole).toBe("student");
    expect(summary.primaryInstructor?.name).toBe("Meera Iyer");
    expect(summary.activeStudents).toBe(4);
  });

  it("shows emails and subscription state to staff only", async () => {
    const staffView = await t.core.batches.members(await t.as("meera.iyer"), morning, {
      status: "active",
    });
    const vikram = staffView.find((m) => m.name === "Vikram Shah")!;
    expect(vikram.email).toBe(seedEmail("vikram.shah"));
    expect(vikram.subscriptionActive).toBe(false);
    expect(staffView.find((m) => m.name === "Ananya Rao")!.subscriptionActive).toBe(true);
    const studentView = await t.core.batches.members(await t.as("ananya.rao"), morning, {
      status: "active",
    });
    expect(studentView.every((m) => m.email === null && m.subscriptionActive === null)).toBe(true);
    expect(
      await code(t.core.batches.members(await t.as("ananya.rao"), morning, { status: "all" })),
    ).toBe("FORBIDDEN");
  });
});

describe("creating and configuring batches", () => {
  let created: string;

  it("lets only admins create batches", async () => {
    const input = { name: "Weekend Restore", capacity: 2, timeZone: "Asia/Kolkata" };
    expect(await code(t.core.batches.create(await t.as("meera.iyer"), input, meta()))).toBe(
      "FORBIDDEN",
    );
    expect(await code(t.core.batches.create(await t.as("ananya.rao"), input, meta()))).toBe(
      "FORBIDDEN",
    );
    const batch = await t.core.batches.create(await t.as("admin"), input, meta());
    created = batch.id;
    expect(batch).toMatchObject({ slug: "weekend-restore", status: "draft", activeStudents: 0 });
    const again = await t.core.batches.create(await t.as("admin"), input, meta());
    expect(again.slug).toBe("weekend-restore-2");
  });

  it("assigns instructors, and rejects accounts that aren't instructors", async () => {
    const admin = await t.as("admin");
    const meera = await userId("meera.iyer");
    const arjun = await userId("arjun.menon");
    expect(
      await code(
        t.core.batches.setInstructors(
          admin,
          created,
          { primaryInstructorId: await userId("ananya.rao") },
          meta(),
        ),
      ),
    ).toBe("VALIDATION_FAILED");
    const batch = await t.core.batches.setInstructors(
      admin,
      created,
      { primaryInstructorId: arjun, assistantInstructorIds: [meera] },
      meta(),
    );
    expect(batch.primaryInstructor?.name).toBe("Arjun Menon");
    expect(batch.assistantInstructors.map((a) => a.name)).toEqual(["Meera Iyer"]);
    // Swap roles: the one-primary rule holds during the change.
    const swapped = await t.core.batches.setInstructors(
      admin,
      created,
      { primaryInstructorId: meera, assistantInstructorIds: [] },
      meta(),
    );
    expect(swapped.primaryInstructor?.name).toBe("Meera Iyer");
    expect(swapped.assistantInstructors).toEqual([]);
    expect(
      await code(
        t.core.batches.setInstructors(
          await t.as("meera.iyer"),
          created,
          { primaryInstructorId: meera },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
  });

  it("enforces capacity when enrolling, and capacity changes", async () => {
    const meera = await t.as("meera.iyer");
    await t.core.batches.update(await t.as("admin"), created, { status: "active" }, meta());
    await t.core.batches.enroll(meera, created, await userId("ananya.rao"), meta());
    await t.core.batches.enroll(meera, created, await userId("rahul.verma"), meta());
    expect(
      await code(t.core.batches.enroll(meera, created, await userId("sneha.patil"), meta())),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(t.core.batches.enroll(meera, created, await userId("ananya.rao"), meta())),
    ).toBe("CONFLICT");
    expect(
      await code(t.core.batches.update(await t.as("admin"), created, { capacity: 1 }, meta())),
    ).toBe("BUSINESS_RULE_VIOLATION");
    const bigger = await t.core.batches.update(
      await t.as("admin"),
      created,
      { capacity: 3 },
      meta(),
    );
    expect(bigger.capacity).toBe(3);
  });

  it("lets assigned instructors change only description and posting mode", async () => {
    const meera = await t.as("meera.iyer");
    expect(await code(t.core.batches.update(meera, created, { capacity: 50 }, meta()))).toBe(
      "FORBIDDEN",
    );
    const updated = await t.core.batches.update(
      meera,
      created,
      { postingMode: "instructors", description: "Slow, restorative practice." },
      meta(),
    );
    expect(updated.postingMode).toBe("instructors");
  });

  it("records the batch history for staff", async () => {
    const history = await t.core.batches.history(await t.as("admin"), created, { limit: 50 });
    const actions = history.data.map((h) => h.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "batch.created",
        "batch.instructors_changed",
        "batch.student_enrolled",
        "batch.updated",
        "batch.status_changed",
      ]),
    );
    expect(history.data[0]!.actor?.name).toBeTruthy();
    expect(
      await code(t.core.batches.history(await t.as("ananya.rao"), created, { limit: 10 })),
    ).toBe("FORBIDDEN");
  });
});

describe("enrolment and removal", () => {
  it("lets assigned instructors enroll and remove students, and nobody else", async () => {
    const sneha = await userId("sneha.patil");
    expect(
      await code(t.core.batches.enroll(await t.as("arjun.menon"), morning, sneha, meta())),
    ).toBe("NOT_FOUND");
    expect(
      await code(t.core.batches.enroll(await t.as("ananya.rao"), morning, sneha, meta())),
    ).toBe("FORBIDDEN");
    const member = await t.core.batches.enroll(await t.as("meera.iyer"), morning, sneha, meta());
    expect(member).toMatchObject({ name: "Sneha Patil", memberRole: "student", status: "active" });
    const [welcome] = await t.core.db
      .select()
      .from(notifications)
      .where(
        and(
          eq(notifications.userId, sneha),
          eq(notifications.title, "Welcome to Morning Hatha Flow"),
        ),
      );
    expect(welcome).toBeDefined();

    expect(
      (await t.core.batches.list(await t.refresh("sneha.patil"), { limit: 10 })).data,
    ).toHaveLength(2);
    await t.core.batches.removeStudent(await t.as("meera.iyer"), morning, sneha, meta());
    expect(await code(t.core.batches.get(await t.as("sneha.patil"), morning))).toBe("NOT_FOUND");
    // History is kept: the removed membership is visible to staff.
    const all = await t.core.batches.members(await t.as("meera.iyer"), morning, { status: "all" });
    expect(all.find((m) => m.userId === sneha)?.status).toBe("removed");
  });

  it("refuses to enroll a non-student account", async () => {
    expect(
      await code(
        t.core.batches.enroll(await t.as("admin"), morning, await userId("arjun.menon"), meta()),
      ),
    ).toBe("NOT_FOUND");
  });
});

describe("schedules and sessions", () => {
  it("generates sessions in the batch's time zone and cancels them when a rule ends", async () => {
    const admin = await t.as("admin");
    const batch = await t.core.batches.create(
      admin,
      { name: "Sunrise Pranayama", capacity: 10, timeZone: "Asia/Kolkata", status: "active" },
      meta(),
    );
    const today = new Date().toISOString().slice(0, 10);
    const rule = await t.core.batches.createSchedule(
      admin,
      batch.id,
      {
        weekdays: [0, 1, 2, 3, 4, 5, 6],
        startTime: "06:30",
        durationMinutes: 45,
        validFrom: today,
      },
      meta(),
    );
    const sessions = await t.core.batches.sessions(admin, batch.id, {});
    expect(sessions.length).toBeGreaterThanOrEqual(27);
    // 06:30 in Kolkata is 01:00 UTC.
    expect(sessions.every((s) => s.startsAt.endsWith("T01:00:00.000Z"))).toBe(true);
    expect(
      sessions.every(
        (s) => new Date(s.endsAt).getTime() - new Date(s.startsAt).getTime() === 45 * 60_000,
      ),
    ).toBe(true);

    const again = await t.core.batches.generateUpcomingSessions();
    const sameBatch = await t.core.batches.sessions(admin, batch.id, {});
    expect(sameBatch).toHaveLength(sessions.length);
    expect(again.sessions).toBeGreaterThanOrEqual(0);

    const endDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
    await t.core.batches.endSchedule(admin, batch.id, rule.id, { validUntil: endDate }, meta());
    const after = await t.core.batches.sessions(admin, batch.id, {});
    const cancelled = after.filter((s) => s.status === "cancelled");
    expect(cancelled.length).toBeGreaterThan(15);
    expect(cancelled.every((s) => s.cancelledReason === "Schedule ended")).toBe(true);
  });

  it("cancels upcoming sessions when a batch is archived", async () => {
    const admin = await t.as("admin");
    const batch = await t.core.batches.create(
      admin,
      { name: "Short Course", capacity: 10, status: "active" },
      meta(),
    );
    await t.core.batches.createSchedule(
      admin,
      batch.id,
      {
        weekdays: [1, 3],
        startTime: "19:00",
        durationMinutes: 60,
        validFrom: new Date().toISOString().slice(0, 10),
      },
      meta(),
    );
    await t.core.batches.update(admin, batch.id, { status: "archived" }, meta());
    const rows = await t.core.db
      .select({ status: classSessions.status })
      .from(classSessions)
      .where(eq(classSessions.batchId, batch.id));
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.status === "cancelled")).toBe(true);
    expect(
      await code(t.core.batches.enroll(admin, batch.id, await userId("ananya.rao"), meta())),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });

  it("only lets staff manage schedules", async () => {
    expect(
      await code(
        t.core.batches.createSchedule(
          await t.as("ananya.rao"),
          morning,
          { weekdays: [6], startTime: "08:00", durationMinutes: 60, validFrom: "2027-01-01" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
  });
});

describe("attendance", () => {
  it("summarises attendance for staff and hides it from students", async () => {
    const report = await t.core.batches.attendance(await t.as("meera.iyer"), morning, { days: 30 });
    expect(report.sessions.length).toBeGreaterThan(0);
    const recorded = report.sessions.reduce((sum, s) => sum + s.recorded, 0);
    expect(recorded).toBeGreaterThan(0);
    const ananya = report.students.find((s) => s.name === "Ananya Rao")!;
    expect(ananya.sessions).toBeGreaterThan(0);
    expect(ananya.rate).toBeGreaterThanOrEqual(0);
    expect(
      await code(t.core.batches.attendance(await t.as("ananya.rao"), morning, { days: 30 })),
    ).toBe("FORBIDDEN");
    expect(
      await code(t.core.batches.attendance(await t.as("arjun.menon"), morning, { days: 30 })),
    ).toBe("NOT_FOUND");
  });

  it("writes every change to the audit log in the same transaction", async () => {
    const rows = await t.core.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(and(eq(auditLogs.entityType, "batch"), eq(auditLogs.entityId, morning)));
    expect(rows.map((r) => r.action)).toEqual(
      expect.arrayContaining(["batch.student_enrolled", "batch.student_removed"]),
    );
  });
});
