import { listAuditLogsQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";

/** GET /api/v1/admin/audit-logs: append-only record of administrative actions (admin). */
export const GET = apiRoute(
  { auth: ["audit_logs.read"], query: listAuditLogsQuerySchema },
  async (ctx) => {
    const { data, nextCursor } = await ctx.core.auditLogs.list(actorOf(ctx), ctx.query);
    return Response.json(
      { data, page: { nextCursor } },
      { headers: { "cache-control": "no-store" } },
    );
  },
);
