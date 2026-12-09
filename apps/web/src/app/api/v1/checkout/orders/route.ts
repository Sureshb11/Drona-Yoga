import { checkoutRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/**
 * POST /api/v1/checkout/orders: prices the request on the server and creates the Razorpay order.
 * Send an `Idempotency-Key` header so a retried request returns the same order.
 */
export const POST = apiRoute(
  { auth: ["subscriptions.purchase"], body: checkoutRequestSchema },
  async (ctx) =>
    jsonData(
      await ctx.core.billing.createOrder(
        actorOf(ctx),
        ctx.body,
        ctx.request.headers.get("idempotency-key"),
        ctx.meta,
      ),
      ctx.requestId,
      201,
    ),
);
