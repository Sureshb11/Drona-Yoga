import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool, neonConfig } from "@neondatabase/serverless";
import { toRuntimePooledUrl } from "../runtime-url";

// Sets up the least-privilege `app_runtime` role on a Neon database (sql/app-role.sql, D-54),
// gives it a new random password and writes the app's pooled DATABASE_URL for that role to
// stdout, for piping straight into `vercel env add DATABASE_URL …`. The password and URL are
// never shown: the script refuses to write them to a terminal.
//
// Needs the owner's direct (unpooled) URL in DATABASE_URL_UNPOOLED; .env.local is not read, so
// it can never fall back to another database. Production needs ROLE_ALLOW_PRODUCTION=true.
// Running it again rotates the password (update DATABASE_URL in Vercel with the new output).

const ownerUrl = process.env.DATABASE_URL_UNPOOLED;
if (!ownerUrl || !/^postgres(ql)?:\/\//.test(ownerUrl)) {
  console.error("Set DATABASE_URL_UNPOOLED to the owner's direct postgres:// URL.");
  process.exit(1);
}
const isProduction = process.env.APP_ENV === "production";
if (isProduction && process.env.ROLE_ALLOW_PRODUCTION !== "true") {
  console.error("Refusing to change production roles without ROLE_ALLOW_PRODUCTION=true.");
  process.exit(1);
}
if (process.stdout.isTTY) {
  console.error(
    "Refusing to print the connection string. Pipe it into Vercel, for example:\n" +
      "  pnpm -s db:app-role | vercel env add DATABASE_URL --environment preview --sensitive --yes",
  );
  process.exit(1);
}

if (!neonConfig.webSocketConstructor && typeof globalThis.WebSocket === "function") {
  neonConfig.webSocketConstructor = globalThis.WebSocket;
}
const script = readFileSync(join(import.meta.dirname, "..", "..", "sql", "app-role.sql"), "utf8");
// URL-safe characters only, so it needs no quoting in SQL or in the URL.
const password = randomBytes(32).toString("base64url");

const pool = new Pool({ connectionString: ownerUrl });
try {
  await pool.query(script);
  await pool.query(`ALTER ROLE app_runtime WITH LOGIN PASSWORD '${password}'`);
  const { rows } = await pool.query<{ ddl: boolean; deletes: boolean; audit_update: boolean }>(
    `SELECT has_database_privilege('app_runtime', current_database(), 'CREATE') AS ddl,
            has_table_privilege('app_runtime', 'payments', 'DELETE') AS deletes,
            has_table_privilege('app_runtime', 'audit_logs', 'UPDATE') AS audit_update`,
  );
  const check = rows[0];
  if (!check || check.ddl || check.deletes || check.audit_update) {
    throw new Error("app_runtime has more privileges than sql/app-role.sql grants.");
  }
} finally {
  await pool.end();
}

const runtimeUrl = toRuntimePooledUrl(ownerUrl, password);
const runtime = new Pool({ connectionString: runtimeUrl });
try {
  const { rows } = await runtime.query<{ user: string }>("SELECT current_user AS user");
  if (rows[0]?.user !== "app_runtime") throw new Error("Could not sign in as app_runtime.");
} finally {
  await runtime.end();
}

// Newline: interactive `vercel env add` prompts submit on Enter (the app trims the value).
process.stdout.write(`${runtimeUrl}\n`);
console.error("app_runtime is ready: signed in through the pooler, grants checked.");
