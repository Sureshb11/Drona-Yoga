import {
  assertNotProduction,
  createDatabase,
  loadWebEnv,
  resolveScriptDatabaseUrl,
} from "@repo/db";
import { seedDevelopmentData, SEED_PASSWORD } from "../seed/development";

// Development seed: refuses production, never deletes, and does nothing if already applied.
loadWebEnv();
assertNotProduction("Seeding");

const handle = createDatabase(resolveScriptDatabaseUrl());
try {
  const result = await seedDevelopmentData(handle.db, {
    password: process.env.SEED_PASSWORD ?? SEED_PASSWORD,
  });
  console.log(
    result.created
      ? "Seed data created. Accounts:"
      : "Seed data already present (nothing changed). Accounts:",
  );
  for (const account of result.accounts)
    console.log(`  ${account.role.padEnd(11)} ${account.email}`);
  console.log(
    "Password: see SEED_PASSWORD in packages/core/src/seed/development.ts (or your SEED_PASSWORD).",
  );
} finally {
  await handle.close();
}
