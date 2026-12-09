import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PERMISSIONS, USER_ROLES } from "@repo/contracts";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseHandle } from "./client";
import { MIGRATIONS_FOLDER } from "./migrate";
import {
  auditLogs,
  batchMembers,
  batches,
  payments,
  permissions,
  rolePermissions,
  roles,
  users,
} from "./schema";
import { createTestDatabase } from "./testing";

let handle: DatabaseHandle;
const db = () => handle.db;

beforeAll(async () => {
  handle = await createTestDatabase();
}, 60_000);
afterAll(async () => handle?.close());

async function createUser(email: string, role = "student") {
  const [user] = await db().insert(users).values({ name: email, email, role }).returning();
  return user!;
}

/** Postgres error code from a failed query (drizzle wraps the driver error). */
async function pgErrorCode(run: () => Promise<unknown>): Promise<string | undefined> {
  try {
    await run();
  } catch (error) {
    const e = error as { code?: string; cause?: { code?: string } };
    return e.cause?.code ?? e.code;
  }
  return undefined;
}

describe("migrations", () => {
  it("contain no destructive statements", () => {
    // Destructive changes need explicit approval (DATABASE.md §3). Add an approved file name
    // here only after that approval, with a comment linking the decision.
    const approved = new Set<string>();
    const files = readdirSync(MIGRATIONS_FOLDER).filter((f) => f.endsWith(".sql"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      if (approved.has(file)) continue;
      const body = readFileSync(join(MIGRATIONS_FOLDER, file), "utf8")
        .split("\n")
        .filter((line) => !line.trim().startsWith("--"))
        .join("\n");
      expect(body, file).not.toMatch(/\bDROP\s+(TABLE|COLUMN|TYPE|SCHEMA|INDEX|CONSTRAINT)\b/i);
      // TRUNCATE / DELETE as statements (a `BEFORE TRUNCATE` trigger clause is fine).
      expect(body, file).not.toMatch(/^\s*(TRUNCATE|DELETE\s+FROM|UPDATE\s+\S+\s+SET)\b/im);
    }
  });

  it("seed the roles and every contract permission", async () => {
    const roleKeys = (await db().select().from(roles)).map((r) => r.key).sort();
    expect(roleKeys).toEqual([...USER_ROLES].sort());
    const permissionKeys = (await db().select().from(permissions)).map((p) => p.key).sort();
    expect(permissionKeys).toEqual([...PERMISSIONS].sort());
    const adminGrants = await db()
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.roleKey, "super_admin"));
    expect(adminGrants).toHaveLength(PERMISSIONS.length);
  });

  it("are idempotent when run again", async () => {
    const { runMigrations } = await import("./migrate");
    await expect(runMigrations(handle)).resolves.toBeUndefined();
  });
});

describe("constraints", () => {
  it("rejects a duplicate email regardless of case", async () => {
    await createUser("dup@example.com");
    expect(await pgErrorCode(() => createUser("DUP@example.com"))).toBe("23505");
  });

  it("rejects an unknown role through the roles foreign key", async () => {
    expect(await pgErrorCode(() => createUser("x@example.com", "owner"))).toBe("23503");
  });

  it("allows only one active primary instructor per batch", async () => {
    const [a, b] = [
      await createUser("ia@example.com", "instructor"),
      await createUser("ib@example.com", "instructor"),
    ];
    const [batch] = await db()
      .insert(batches)
      .values({ name: "Morning", slug: "morning", capacity: 10 })
      .returning();
    await db()
      .insert(batchMembers)
      .values({ batchId: batch!.id, userId: a.id, memberRole: "primary_instructor" });
    const code = await pgErrorCode(() =>
      db()
        .insert(batchMembers)
        .values({ batchId: batch!.id, userId: b.id, memberRole: "primary_instructor" }),
    );
    expect(code).toBe("23505");
  });
});

describe("triggers", () => {
  it("maintain updated_at on raw SQL updates", async () => {
    const user = await createUser("ts@example.com");
    await db().execute(
      sql`update users set updated_at = '2020-01-01' , name = 'Renamed' where id = ${user.id}`,
    );
    const [after] = await db().select().from(users).where(eq(users.id, user.id));
    expect(after!.updatedAt.getFullYear()).toBeGreaterThan(2020);
  });

  it("forbid deleting payments", async () => {
    const student = await createUser("pay@example.com");
    const [payment] = await db()
      .insert(payments)
      .values({
        studentId: student.id,
        receiptNumber: "RCPT-2026-00001",
        providerOrderId: "order_test_1",
        amountPaise: 150000,
        lineItems: [],
      })
      .returning();
    expect(await pgErrorCode(() => db().delete(payments).where(eq(payments.id, payment!.id)))).toBe(
      "23001",
    );
  });

  it("keep audit logs append-only", async () => {
    const [log] = await db()
      .insert(auditLogs)
      .values({ action: "test.created", entityType: "test" })
      .returning();
    expect(
      await pgErrorCode(() =>
        db().update(auditLogs).set({ action: "changed" }).where(eq(auditLogs.id, log!.id)),
      ),
    ).toBe("23001");
    expect(await pgErrorCode(() => db().delete(auditLogs).where(eq(auditLogs.id, log!.id)))).toBe(
      "23001",
    );
  });
});
