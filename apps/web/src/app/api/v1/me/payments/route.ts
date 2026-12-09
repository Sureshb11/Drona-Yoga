import { listMyPaymentsQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

/** GET /api/v1/me/payments: the caller's payments, newest first. */
export const GET = apiRoute(
  { auth: ["payments.read_own"], query: listMyPaymentsQuerySchema },
  async (ctx) => {
    const { data, nextCursor } = await ctx.core.billing.myPayments(actorOf(ctx), ctx.query);
    return jsonPage({ data, page: { nextCursor } }, ctx.requestId);
  },
);
