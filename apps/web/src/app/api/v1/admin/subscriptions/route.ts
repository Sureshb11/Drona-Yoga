import { listAdminSubscriptionsQuerySchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

/** GET /api/v1/admin/subscriptions: plan and add-on items with filters, newest first. */
export const GET = apiRoute(
  { auth: ["subscriptions.manage"], query: listAdminSubscriptionsQuerySchema },
  async (ctx) => {
    const { data, nextCursor } = await ctx.core.billingAdmin.listSubscriptions(ctx.query);
    return jsonPage({ data, page: { nextCursor } }, ctx.requestId);
  },
);
