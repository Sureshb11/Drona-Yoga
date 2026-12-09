import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/admin/reports/subscriptions: members, plan mix, recent sales and revenue. */
export const GET = apiRoute({ auth: ["reports.read"] }, async (ctx) =>
  jsonData(await ctx.core.billingAdmin.report(), ctx.requestId),
);
