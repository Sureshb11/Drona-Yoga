import { checkoutRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/checkout/quote: the server's price for a plan and/or add-ons. Creates nothing. */
export const POST = apiRoute(
  { auth: ["subscriptions.purchase"], body: checkoutRequestSchema },
  async (ctx) => jsonData(await ctx.core.billing.quote(actorOf(ctx), ctx.body), ctx.requestId),
);
