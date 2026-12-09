/**
 * Refuses to run a development-only operation (seeding, resets of local data) against
 * production. Checked from the environment, never from user input.
 */
export function assertNotProduction(operation: string, env: NodeJS.ProcessEnv = process.env): void {
  const appEnv = env.APP_ENV ?? "development";
  if (appEnv === "production" || env.NODE_ENV === "production" || env.VERCEL_ENV === "production") {
    throw new Error(`${operation} is disabled in production.`);
  }
}
