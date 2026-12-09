import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseHandle } from "./client";
import { runMigrations } from "./migrate";
import * as schema from "./schema";

// sql/app-role.sql against a fully migrated database: the runtime role can use rows, and can't
// change the schema, delete protected records, edit the audit log or touch the migrations journal.
const script = readFileSync(join(import.meta.dirname, "..", "sql", "app-role.sql"), "utf8");
const client = new PGlite();

beforeAll(async () => {
  const handle: DatabaseHandle = {
    db: drizzle({ client, schema }),
    driver: "pglite",
    close: () => client.close(),
  };
  await runMigrations(handle);
  await client.exec(script);
  await client.exec(script); // idempotent
}, 60_000);
afterAll(async () => client.close());

async function asRuntime(statement: string): Promise<string> {
  try {
    await client.exec(`SET ROLE app_runtime; ${statement}`);
    return "ok";
  } catch (error) {
    return (error as { code?: string }).code ?? "error";
  } finally {
    await client.exec("RESET ROLE");
  }
}

const DENIED = "42501"; // insufficient_privilege

describe("app_runtime role", () => {
  it("is not a superuser and can't create roles or databases", async () => {
    const { rows } = await client.query<{
      rolsuper: boolean;
      rolcreaterole: boolean;
      rolcreatedb: boolean;
    }>("select rolsuper, rolcreaterole, rolcreatedb from pg_roles where rolname = 'app_runtime'");
    expect(rows).toEqual([{ rolsuper: false, rolcreaterole: false, rolcreatedb: false }]);
  });

  it("reads and writes ordinary rows", async () => {
    expect(await asRuntime("SELECT count(*) FROM users")).toBe("ok");
    expect(
      await asRuntime(
        "INSERT INTO users (name, email, role) VALUES ('Role Test', 'role.test@example.test', 'student')",
      ),
    ).toBe("ok");
    expect(
      await asRuntime(
        "UPDATE users SET name = 'Role Test 2' WHERE email = 'role.test@example.test'",
      ),
    ).toBe("ok");
    expect(await asRuntime("DELETE FROM rate_limits WHERE false")).toBe("ok");
  });

  it("can't change the schema", async () => {
    expect(await asRuntime("CREATE TABLE runtime_probe (id int)")).toBe(DENIED);
    expect(await asRuntime("ALTER TABLE users ADD COLUMN runtime_probe int")).toBe(DENIED);
    expect(await asRuntime("DROP TABLE rate_limits")).toBe(DENIED);
  });

  it("can't delete protected records or edit the audit log", async () => {
    for (const table of [
      "payments",
      "payment_events",
      "subscriptions",
      "attendance_records",
      "audit_logs",
    ]) {
      expect(await asRuntime(`DELETE FROM ${table} WHERE false`)).toBe(DENIED);
      expect(await asRuntime(`TRUNCATE ${table}`)).toBe(DENIED);
    }
    expect(await asRuntime("UPDATE audit_logs SET action = action WHERE false")).toBe(DENIED);
    expect(await asRuntime("SELECT count(*) FROM audit_logs")).toBe("ok");
  });

  it("can't read or change the migrations journal", async () => {
    expect(await asRuntime("SELECT count(*) FROM drizzle.__drizzle_migrations")).toBe(DENIED);
  });
});
