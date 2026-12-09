import type { AuditLogEntry, ListAuditLogsQuery } from "@repo/contracts";
import { auditLogs, type Database } from "@repo/db";
import { and, desc, eq, lt, or, type SQL } from "drizzle-orm";
import { requirePermission, type Actor } from "../auth/context";
import { decodeCursor, encodeCursor } from "./pagination";

export function createAuditLogService(deps: { db: Database }) {
  const { db } = deps;
  return {
    async list(
      actor: Actor,
      query: ListAuditLogsQuery,
    ): Promise<{ data: AuditLogEntry[]; nextCursor: string | null }> {
      requirePermission(actor, "audit_logs.read");
      const cursor = decodeCursor(query.cursor);
      const filters: SQL[] = [];
      if (query.entityType) filters.push(eq(auditLogs.entityType, query.entityType));
      if (query.entityId) filters.push(eq(auditLogs.entityId, query.entityId));
      if (query.actorId) filters.push(eq(auditLogs.actorId, query.actorId));
      if (cursor) {
        filters.push(
          or(
            lt(auditLogs.createdAt, cursor.createdAt),
            and(eq(auditLogs.createdAt, cursor.createdAt), lt(auditLogs.id, cursor.id)),
          )!,
        );
      }
      const rows = await db
        .select()
        .from(auditLogs)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: page.map((r) => ({
          id: r.id,
          actorId: r.actorId,
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
          before: r.before,
          after: r.after,
          requestId: r.requestId,
          createdAt: r.createdAt.toISOString(),
        })),
        nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
      };
    },
  };
}
