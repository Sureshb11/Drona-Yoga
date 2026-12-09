import { auditLogs, type DbExecutor } from "@repo/db";
import type { Actor, RequestMeta } from "../auth/context";

const SENSITIVE_KEYS = /pass(word)?|token|secret|hash|otp/i;

/** Removes secrets from snapshots before they are stored. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, SENSITIVE_KEYS.test(k) ? "[redacted]" : redact(v)]),
    );
  }
  return value;
}

/** Appends an audit entry. Pass the transaction so the entry commits with the change it records. */
export async function recordAudit(
  db: DbExecutor,
  entry: {
    actor: Pick<Actor, "userId"> | null;
    action: string;
    entityType: string;
    entityId?: string | null;
    before?: unknown;
    after?: unknown;
    meta?: RequestMeta | null;
  },
): Promise<void> {
  await db.insert(auditLogs).values({
    actorId: entry.actor?.userId ?? null,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId ?? null,
    before: entry.before === undefined ? null : redact(entry.before),
    after: entry.after === undefined ? null : redact(entry.after),
    ipAddress: entry.meta?.ipAddress ?? null,
    requestId: entry.meta?.requestId ?? null,
  });
}
