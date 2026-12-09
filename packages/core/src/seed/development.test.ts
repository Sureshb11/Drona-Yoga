import { batchMembers, classSessions, payments, studentSubscriptions, users } from "@repo/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestCore, meta, type TestCore } from "../testing/harness";
import { SEED_ACCOUNTS, SEED_PASSWORD, seedDevelopmentData, seedEmail } from "./development";

let core: TestCore;
beforeAll(async () => {
  core = await createTestCore();
}, 60_000);
afterAll(async () => core?.handle.close());

describe("development seed", () => {
  it("creates accounts for all three roles with related data", async () => {
    const result = await seedDevelopmentData(core.db);
    expect(result.created).toBe(true);
    const rows = await core.db.select({ role: users.role }).from(users);
    expect(new Set(rows.map((r) => r.role))).toEqual(
      new Set(["super_admin", "instructor", "student"]),
    );
    expect(rows).toHaveLength(SEED_ACCOUNTS.length);
    expect((await core.db.select().from(batchMembers)).length).toBeGreaterThan(5);
    expect((await core.db.select().from(classSessions)).length).toBeGreaterThan(5);
    expect((await core.db.select().from(payments)).length).toBe(5);
    expect(
      (
        await core.db
          .select()
          .from(studentSubscriptions)
          .where(eq(studentSubscriptions.kind, "addon"))
      ).length,
    ).toBe(3);
  });

  it("lets every seeded account sign in with the development password", async () => {
    for (const account of SEED_ACCOUNTS) {
      const { body } = await core.authService.signIn(
        { email: seedEmail(account.local), password: SEED_PASSWORD },
        meta(),
        {
          includeToken: false,
        },
      );
      expect(body.user.role).toBe(account.role);
    }
  });

  it("does nothing on a second run (never duplicates or deletes)", async () => {
    const before = (await core.db.select().from(users)).length;
    expect((await seedDevelopmentData(core.db)).created).toBe(false);
    expect((await core.db.select().from(users)).length).toBe(before);
  });
});
