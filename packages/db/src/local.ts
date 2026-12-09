import { existsSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** apps/web: the app whose .env.local and local database the CLI scripts share. */
export const WEB_APP_DIR = fileURLToPath(new URL("../../../apps/web/", import.meta.url));

/** Loads apps/web/.env.local into process.env for CLI scripts (existing variables win). */
export function loadWebEnv(): void {
  const file = resolve(WEB_APP_DIR, ".env.local");
  if (existsSync(file)) process.loadEnvFile(file);
}

/**
 * Database URL for CLI scripts: DATABASE_URL_UNPOOLED, then DATABASE_URL, then (outside
 * production only) the same local PGlite database `pnpm dev:web` uses. Relative PGlite paths
 * are resolved from apps/web, exactly as the web app resolves them.
 */
export function resolveScriptDatabaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const url = env.DATABASE_URL_UNPOOLED ?? env.DATABASE_URL;
  const isProduction = env.APP_ENV === "production" || env.VERCEL_ENV === "production";
  if (!url) {
    if (isProduction) throw new Error("Set DATABASE_URL.");
    return `pglite:${resolve(WEB_APP_DIR, ".data/dev-db")}`;
  }
  if (url.startsWith("pglite:")) {
    const location = url.slice("pglite:".length);
    if (location !== "memory" && !isAbsolute(location))
      return `pglite:${resolve(WEB_APP_DIR, location)}`;
  }
  return url;
}
