import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { paymentId: string };

/** GET /api/v1/me/payments/{paymentId}: status, and the receipt once Razorpay confirmed it. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: ["payments.read_own"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.billing.myPayment(actorOf(ctx), uuidSchema.parse(params.paymentId)),
      ctx.requestId,
    ),
);
