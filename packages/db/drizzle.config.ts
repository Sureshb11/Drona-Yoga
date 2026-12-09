import { defineConfig } from "drizzle-kit";

// Used only to generate SQL migrations from the schema (`pnpm --filter @repo/db db:generate`).
// Migrations are applied by src/scripts/migrate.ts, never by `drizzle-kit push`.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/index.ts",
  out: "./migrations",
  strict: true,
  verbose: true,
});
