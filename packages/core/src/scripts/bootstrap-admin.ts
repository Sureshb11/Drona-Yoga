import { parseArgs } from "node:util";
import { createDatabase, loadWebEnv, resolveScriptDatabaseUrl } from "@repo/db";
import { AppError } from "../errors";
import { bootstrapFirstAdmin } from "../services/bootstrap-admin";

// Makes the first admin of a fresh deployment: `pnpm admin:bootstrap --email owner@example.com`.
// The account must already be registered and confirmed in the app. Refuses once any active admin
// exists. Against production it also needs BOOTSTRAP_ALLOW_PRODUCTION=true, so it is deliberate.
loadWebEnv();
const { values } = parseArgs({ options: { email: { type: "string" } } });
if (!values.email) {
  console.error("Usage: pnpm admin:bootstrap --email <registered and confirmed email>");
  process.exit(1);
}
const isProduction =
  process.env.APP_ENV === "production" || process.env.VERCEL_ENV === "production";
if (isProduction && process.env.BOOTSTRAP_ALLOW_PRODUCTION !== "true") {
  console.error("Refusing to bootstrap production without BOOTSTRAP_ALLOW_PRODUCTION=true.");
  process.exit(1);
}

const handle = createDatabase(resolveScriptDatabaseUrl());
try {
  const result = await bootstrapFirstAdmin(handle.db, { email: values.email });
  console.log(`${result.email} is now an admin (${handle.driver}). The change is in audit_logs.`);
} catch (error) {
  console.error(error instanceof AppError ? error.message : error);
  process.exitCode = 1;
} finally {
  await handle.close();
}
