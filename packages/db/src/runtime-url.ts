/**
 * The app's DATABASE_URL for the least-privilege `app_runtime` role (sql/app-role.sql, D-54),
 * built from the owner's direct Neon URL: same database and options, the runtime role's
 * credentials, and Neon's pooled host (`ep-…-pooler.…`), which serverless functions should use.
 */
export function toRuntimePooledUrl(ownerUrl: string, password: string): string {
  const url = new URL(ownerUrl);
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error("Expected a postgres:// or postgresql:// URL.");
  }
  const [endpoint, ...rest] = url.hostname.split(".");
  if (!endpoint || rest.length === 0) throw new Error("Expected a Neon host name.");
  if (!endpoint.endsWith("-pooler")) url.hostname = [`${endpoint}-pooler`, ...rest].join(".");
  url.username = "app_runtime";
  url.password = password;
  if (!url.searchParams.has("sslmode")) url.searchParams.set("sslmode", "require");
  return url.toString();
}
