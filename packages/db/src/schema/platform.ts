import { index, integer, jsonb, pgTable, primaryKey, text, uuid } from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./columns";
import { users } from "./auth";

/**
 * Append-only record of security-relevant and administrative actions. A trigger (migration
 * 0001) rejects UPDATE and DELETE, so history can't be rewritten through the app.
 */
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: id(),
    actorId: uuid("actor_id").references(() => users.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    /** Redacted before/after snapshots. */
    before: jsonb("before"),
    after: jsonb("after"),
    ipAddress: text("ip_address"),
    requestId: text("request_id"),
    ...timestamps,
  },
  (t) => [
    index("audit_logs_created_idx").on(t.createdAt),
    index("audit_logs_actor_idx").on(t.actorId, t.createdAt),
    index("audit_logs_entity_idx").on(t.entityType, t.entityId),
  ],
);

/** Fixed-window counters for rate limiting (works on serverless without another service). */
export const rateLimits = pgTable(
  "rate_limits",
  {
    key: text("key").notNull(),
    windowStart: tstz("window_start").notNull(),
    count: integer("count").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.key, t.windowStart], name: "rate_limits_pkey" }),
    index("rate_limits_window_idx").on(t.windowStart),
  ],
);
