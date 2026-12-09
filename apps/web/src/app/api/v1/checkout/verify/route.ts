import { verifyPaymentRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/**
 * POST /api/v1/checkout/verify: what Razorpay Checkout returned. The server checks the signature,
 * then asks Razorpay for the payment and activates only a capture for the exact order amount.
 */
export const POST = apiRoute(
  { auth: ["subscriptions.purchase"], body: verifyPaymentRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.billing.verify(actorOf(ctx), ctx.body, ctx.meta), ctx.requestId),
);
