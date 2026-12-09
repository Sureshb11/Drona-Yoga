import { rateLimits, type DbExecutor } from "@repo/db";
import { sql } from "drizzle-orm";
import { AppError } from "../errors";

export interface RateLimitRule {
  /** Maximum requests per window. */
  limit: number;
  windowSeconds: number;
}

/** Limits for sensitive endpoints (SECURITY.md §2). Keys combine the bucket with IP or email. */
export const RATE_LIMITS = {
  signIn: { limit: 5, windowSeconds: 60 },
  signUp: { limit: 5, windowSeconds: 600 },
  passwordReset: { limit: 3, windowSeconds: 900 },
  verificationEmail: { limit: 3, windowSeconds: 900 },
  verifyToken: { limit: 10, windowSeconds: 600 },
  /** Per admin: instructor invites and invite resends together. */
  adminInvite: { limit: 20, windowSeconds: 3600 },
} as const satisfies Record<string, RateLimitRule>;

/**
 * Fixed-window counter in Postgres: one atomic upsert per call, so concurrent requests on
 * different serverless instances share the count. Throws RATE_LIMITED when exceeded.
 */
export async function consumeRateLimit(
  db: DbExecutor,
  key: string,
  rule: RateLimitRule,
  now: Date = new Date(),
): Promise<void> {
  const windowMs = rule.windowSeconds * 1000;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const [row] = await db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  if ((row?.count ?? 0) > rule.limit) {
    const retryAfter = Math.max(
      1,
      Math.ceil((windowStart.getTime() + windowMs - now.getTime()) / 1000),
    );
    throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a moment and try again.", {
      retryAfter,
    });
  }
}
