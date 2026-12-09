import { PERMISSIONS, USER_ROLES, type Permission } from "@repo/contracts";
import { auditLogs, rolePermissions } from "@repo/db";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppError } from "../errors";
import { createSignedInUser, createTestCore, meta, type TestCore } from "../testing/harness";
import { requirePermission, requireRole, type Actor } from "./context";
import { DEFAULT_ROLE_PERMISSIONS, loadRolePermissions } from "./permissions";

let core: TestCore;
let admin: Awaited<ReturnType<typeof createSignedInUser>>;
let instructor: Awaited<ReturnType<typeof createSignedInUser>>;
let student: Awaited<ReturnType<typeof createSignedInUser>>;

beforeAll(async () => {
  core = await createTestCore();
  admin = await createSignedInUser(core, "admin@example.com", "super_admin");
  instructor = await createSignedInUser(core, "teacher@example.com", "instructor");
  student = await createSignedInUser(core, "learner@example.com");
}, 60_000);
afterAll(async () => core?.handle.close());

async function codeOf(run: () => Promise<unknown> | unknown): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof AppError) return error.code;
    throw error;
  }
}

describe("role permissions", () => {
  it.each(USER_ROLES)("database grants for %s match the defaults in code", async (role) => {
    expect(await loadRolePermissions(core.db, role)).toEqual(
      [...DEFAULT_ROLE_PERMISSIONS[role]].sort(),
    );
  });

  it("gives admins every permission and keeps admin-only permissions away from other roles", () => {
    const adminOnly: Permission[] = [
      "users.read",
      "users.manage",
      "audit_logs.read",
      "plans.manage",
      "payments.read_all",
      "settings.manage",
    ];
    expect(new Set(DEFAULT_ROLE_PERMISSIONS.super_admin)).toEqual(new Set(PERMISSIONS));
    for (const permission of adminOnly) {
      expect(DEFAULT_ROLE_PERMISSIONS.instructor).not.toContain(permission);
      expect(DEFAULT_ROLE_PERMISSIONS.student).not.toContain(permission);
    }
  });

  it("reads grants from the database at request time (a revoked grant takes effect)", async () => {
    await core.db
      .delete(rolePermissions)
      .where(
        and(
          eq(rolePermissions.roleKey, "student"),
          eq(rolePermissions.permissionKey, "messages.post"),
        ),
      );
    const actor = await core.authService.resolveActor(student.headers);
    expect(actor?.permissions.has("messages.post")).toBe(false);
    await core.db
      .insert(rolePermissions)
      .values({ roleKey: "student", permissionKey: "messages.post" });
  });
});

describe("guards", () => {
  const base: Actor = {
    userId: "00000000-0000-4000-8000-000000000000",
    sessionId: "s",
    email: "x@example.com",
    name: "X",
    role: "student",
    status: "active",
    emailVerified: true,
    permissions: new Set<Permission>(["classes.join"]),
  };

  it("rejects anonymous callers with UNAUTHENTICATED", async () => {
    expect(await codeOf(() => requirePermission(null, "classes.join"))).toBe("UNAUTHENTICATED");
  });
  it("rejects missing permissions and wrong roles with FORBIDDEN", async () => {
    expect(await codeOf(() => requirePermission(base, "users.read"))).toBe("FORBIDDEN");
    expect(await codeOf(() => requireRole(base, "super_admin"))).toBe("FORBIDDEN");
    expect(await codeOf(() => requirePermission(base, "classes.join"))).toBeNull();
  });
  it("rejects suspended actors even with the permission", async () => {
    expect(
      await codeOf(() => requirePermission({ ...base, status: "suspended" }, "classes.join")),
    ).toBe("FORBIDDEN");
  });
});

describe("admin user management", () => {
  it.each([
    ["instructor", () => instructor.actor],
    ["student", () => student.actor],
  ])("is forbidden for a %s", async (_role, actor) => {
    expect(await codeOf(() => core.users.list(actor(), { limit: 10 }))).toBe("FORBIDDEN");
    expect(await codeOf(() => core.users.get(actor(), admin.userId))).toBe("FORBIDDEN");
    expect(
      await codeOf(() =>
        core.users.update(
          actor(),
          student.userId,
          { role: "super_admin", reason: "escalate" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
    expect(await codeOf(() => core.auditLogs.list(actor(), { limit: 10 }))).toBe("FORBIDDEN");
  });

  it("lists users for admins with search, filters and cursor pagination", async () => {
    const first = await core.users.list(admin.actor, { limit: 2 });
    expect(first.data).toHaveLength(2);
    expect(first.nextCursor).toBeTruthy();
    const second = await core.users.list(admin.actor, { limit: 2, cursor: first.nextCursor! });
    expect(second.data.map((u) => u.id)).not.toContain(first.data[0]!.id);
    const search = await core.users.list(admin.actor, { limit: 10, q: "teacher" });
    expect(search.data.map((u) => u.email)).toEqual(["teacher@example.com"]);
    const students = await core.users.list(admin.actor, { limit: 10, role: "student" });
    expect(students.data.every((u) => u.role === "student")).toBe(true);
  });

  it("treats LIKE wildcards in search as literal text", async () => {
    expect((await core.users.list(admin.actor, { limit: 10, q: "%" })).data).toHaveLength(0);
  });

  it("rejects a tampered cursor", async () => {
    expect(
      await codeOf(() => core.users.list(admin.actor, { limit: 10, cursor: "bm90LWEtY3Vyc29y" })),
    ).toBe("VALIDATION_FAILED");
  });

  it("returns NOT_FOUND for an unknown user", async () => {
    expect(
      await codeOf(() => core.users.get(admin.actor, "00000000-0000-4000-8000-000000000001")),
    ).toBe("NOT_FOUND");
  });

  it("stops admins from removing their own access or the last admin", async () => {
    expect(
      await codeOf(() =>
        core.users.update(admin.actor, admin.userId, { role: "student", reason: "oops" }, meta()),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await codeOf(() =>
        core.users.update(
          admin.actor,
          admin.userId,
          { status: "suspended", reason: "oops" },
          meta(),
        ),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });

  it("records role changes in the audit log within the same transaction", async () => {
    const target = await createSignedInUser(core, "promote@example.com");
    await core.users.update(
      admin.actor,
      target.userId,
      { role: "instructor", reason: "Joined the team" },
      meta(),
    );
    const [entry] = await core.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, target.userId));
    expect(entry).toMatchObject({
      actorId: admin.userId,
      action: "user.access_changed",
      before: { role: "student", status: "active" },
      after: { role: "instructor", status: "active", reason: "Joined the team" },
    });
    const logs = await core.auditLogs.list(admin.actor, { limit: 5, entityId: target.userId });
    expect(logs.data).toHaveLength(1);
  });

  it("makes no change and writes no audit entry when a safety check fails", async () => {
    const before = await core.db.select().from(auditLogs);
    await codeOf(() =>
      core.users.update(admin.actor, admin.userId, { role: "instructor", reason: "nope" }, meta()),
    );
    const after = await core.db.select().from(auditLogs);
    expect(after).toHaveLength(before.length);
    expect((await core.users.get(admin.actor, admin.userId)).role).toBe("super_admin");
  });
});

describe("own profile", () => {
  it("returns the caller's profile with role-specific details", async () => {
    const me = await core.me.get(student.actor);
    expect(me.user.email).toBe("learner@example.com");
    expect(me.student).not.toBeNull();
    expect(me.instructor).toBeNull();
    const teacher = await core.me.get(instructor.actor);
    expect(teacher.student).toBeNull();
  });

  it("updates profile fields in one transaction and audits the field names only", async () => {
    const me = await core.me.update(
      student.actor,
      {
        name: "Learner Two",
        phone: "+919876543210",
        experienceLevel: "intermediate",
        goals: ["flexibility"],
      },
      meta(),
    );
    expect(me).toMatchObject({
      user: { name: "Learner Two" },
      profile: { phone: "+919876543210" },
      student: { experienceLevel: "intermediate", goals: ["flexibility"] },
    });
    const [entry] = await core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.entityId, student.userId), eq(auditLogs.action, "profile.updated")));
    expect(entry?.after).toEqual({ fields: ["experienceLevel", "goals", "name", "phone"] });
  });

  it("rejects student-only fields for other roles", async () => {
    expect(await codeOf(() => core.me.update(instructor.actor, { goals: ["x"] }, meta()))).toBe(
      "VALIDATION_FAILED",
    );
  });
});
