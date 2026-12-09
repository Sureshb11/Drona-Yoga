import { auditLogs, users } from "@repo/db";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import { createTestCore, meta, type TestCore } from "../testing/harness";
import { bootstrapFirstAdmin } from "./bootstrap-admin";

let core: TestCore;
afterEach(async () => {
  await core.handle.close();
});

async function register(email: string, verify = true) {
  await core.authService.signUp(
    { name: "Owner", email, password: "a long enough password" },
    meta(),
  );
  if (verify)
    await core.db.update(users).set({ emailVerified: true }).where(eq(users.email, email));
}

// Each test migrates a fresh database, which can take several seconds when the suite runs in
// parallel.
describe("bootstrapFirstAdmin", { timeout: 30_000 }, () => {
  it("promotes a confirmed account when there is no admin, with an audit entry", async () => {
    core = await createTestCore();
    await register("owner@example.com");

    const result = await bootstrapFirstAdmin(core.db, { email: "  Owner@Example.com " });

    const [user] = await core.db.select().from(users).where(eq(users.id, result.userId));
    expect(user?.role).toBe("super_admin");
    const entries = await core.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.action, "user.admin_bootstrapped"));
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ actorId: null, entityId: result.userId });
  });

  it("refuses once an active admin exists", async () => {
    core = await createTestCore();
    await register("owner@example.com");
    await register("second@example.com");
    await bootstrapFirstAdmin(core.db, { email: "owner@example.com" });

    await expect(
      bootstrapFirstAdmin(core.db, { email: "second@example.com" }),
    ).rejects.toMatchObject({ code: "BUSINESS_RULE_VIOLATION" });
    const [second] = await core.db
      .select()
      .from(users)
      .where(eq(users.email, "second@example.com"));
    expect(second?.role).toBe("student");
  });

  it("only one of two concurrent runs succeeds", async () => {
    core = await createTestCore();
    await register("a@example.com");
    await register("b@example.com");

    const results = await Promise.allSettled([
      bootstrapFirstAdmin(core.db, { email: "a@example.com" }),
      bootstrapFirstAdmin(core.db, { email: "b@example.com" }),
    ]);

    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const admins = await core.db.select().from(users).where(eq(users.role, "super_admin"));
    expect(admins).toHaveLength(1);
  });

  it("refuses unknown, unconfirmed and suspended accounts", async () => {
    core = await createTestCore();
    await expect(
      bootstrapFirstAdmin(core.db, { email: "nobody@example.com" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    await register("unconfirmed@example.com", false);
    await expect(
      bootstrapFirstAdmin(core.db, { email: "unconfirmed@example.com" }),
    ).rejects.toMatchObject({ code: "BUSINESS_RULE_VIOLATION" });

    await register("suspended@example.com");
    await core.db
      .update(users)
      .set({ status: "suspended" })
      .where(eq(users.email, "suspended@example.com"));
    await expect(
      bootstrapFirstAdmin(core.db, { email: "suspended@example.com" }),
    ).rejects.toMatchObject({ code: "BUSINESS_RULE_VIOLATION" });

    const admins = await core.db.select().from(users).where(eq(users.role, "super_admin"));
    expect(admins).toHaveLength(0);
  });
});
