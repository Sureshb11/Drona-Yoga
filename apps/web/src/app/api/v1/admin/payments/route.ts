import { listAdminPaymentsQuerySchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

/** GET /api/v1/admin/payments: payment history with filters, newest first. */
export const GET = apiRoute(
  { auth: ["payments.read_all"], query: listAdminPaymentsQuerySchema },
  async (ctx) => {
    const { data, nextCursor } = await ctx.core.billingAdmin.listPayments(ctx.query);
    return jsonPage({ data, page: { nextCursor } }, ctx.requestId);
  },
);
