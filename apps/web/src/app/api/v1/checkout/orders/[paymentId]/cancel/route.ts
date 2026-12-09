import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { paymentId: string };

/**
 * POST /api/v1/checkout/orders/{paymentId}/cancel: the student closed Checkout. Marks a pending
 * payment cancelled; a capture Razorpay reports later still activates it.
 */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: ["subscriptions.purchase"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.billing.cancel(actorOf(ctx), uuidSchema.parse(params.paymentId), ctx.meta),
      ctx.requestId,
    ),
);
