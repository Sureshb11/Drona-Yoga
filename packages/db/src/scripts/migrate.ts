import { createDatabase } from "../client";
import { loadWebEnv, resolveScriptDatabaseUrl } from "../local";
import { runMigrations } from "../migrate";

// Applies pending migrations (already-applied ones are skipped). Uses the direct (unpooled)
// URL when set. Production requires MIGRATE_ALLOW_PRODUCTION=true so it is always a deliberate
// deploy step, run after the migration SQL has been reviewed and tested on a Neon branch.
loadWebEnv();
const isProduction =
  process.env.APP_ENV === "production" || process.env.VERCEL_ENV === "production";
if (isProduction && process.env.MIGRATE_ALLOW_PRODUCTION !== "true") {
  console.error("Refusing to migrate production without MIGRATE_ALLOW_PRODUCTION=true.");
  process.exit(1);
}

const handle = createDatabase(resolveScriptDatabaseUrl());
try {
  await runMigrations(handle);
  console.log(`Migrations applied (${handle.driver}).`);
} finally {
  await handle.close();
}
