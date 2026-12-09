import { grantSubscriptionRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/admin/subscriptions/grant: a complimentary plan, with a reason. Audit logged. */
export const POST = apiRoute(
  { auth: ["subscriptions.manage"], body: grantSubscriptionRequestSchema },
  async (ctx) =>
    jsonData(
      { items: await ctx.core.billingAdmin.grant(actorOf(ctx), ctx.body, ctx.meta) },
      ctx.requestId,
      201,
    ),
);
