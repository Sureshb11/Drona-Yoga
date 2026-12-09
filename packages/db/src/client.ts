import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { Pool, neonConfig } from "@neondatabase/serverless";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import { drizzle as drizzleNeon } from "drizzle-orm/neon-serverless";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import * as schema from "./schema";
import { sql } from "drizzle-orm";

export type Schema = typeof schema;
export type Database = PgDatabase<PgQueryResultHKT, Schema>;
export type Transaction = PgTransaction<
  PgQueryResultHKT,
  Schema,
  ExtractTablesWithRelations<Schema>
>;
/** Either the database or an open transaction: services accept both so callers can compose. */
export type DbExecutor = Database | Transaction;

export interface DatabaseHandle {
  db: Database;
  driver: "neon" | "pglite";
  close: () => Promise<void>;
}

/**
 * Creates a database handle from a connection URL.
 * - `postgres://…` / `postgresql://…`: Neon serverless driver over WebSockets (a Pool), which
 *   supports interactive transactions (D-16). Use the pooled URL in the app.
 * - `pglite:memory` or `pglite:<directory>`: in-process Postgres (tests and credential-free local
 *   development only; one process at a time per directory).
 */
export function createDatabase(url: string): DatabaseHandle {
  if (/^postgres(ql)?:\/\//.test(url)) {
    if (!neonConfig.webSocketConstructor && typeof globalThis.WebSocket === "function") {
      neonConfig.webSocketConstructor = globalThis.WebSocket;
    }
    const pool = new Pool({ connectionString: url });
    return { db: drizzleNeon({ client: pool, schema }), driver: "neon", close: () => pool.end() };
  }
  if (url.startsWith("pglite:")) {
    const location = url.slice("pglite:".length);
    if (location !== "memory") mkdirSync(dirname(location), { recursive: true });
    const client = location === "memory" ? new PGlite() : new PGlite(location);
    return { db: drizzlePglite({ client, schema }), driver: "pglite", close: () => client.close() };
  }
  throw new Error("DATABASE_URL must start with postgres://, postgresql:// or pglite:");
}

/** One round trip to the database, for readiness checks. Rejects if it takes longer than timeoutMs. */
export async function pingDatabase(handle: DatabaseHandle, timeoutMs = 3000): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Database ping timed out.")), timeoutMs);
  });
  try {
    await Promise.race([handle.db.execute(sql`select 1`), timeout]);
  } finally {
    clearTimeout(timer);
  }
}
