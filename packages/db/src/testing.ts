import { createDatabase, type DatabaseHandle } from "./client";
import { runMigrations } from "./migrate";

/** A fresh in-memory Postgres (PGlite) with every migration applied. For tests only. */
export async function createTestDatabase(): Promise<DatabaseHandle> {
  const handle = createDatabase("pglite:memory");
  await runMigrations(handle);
  return handle;
}
