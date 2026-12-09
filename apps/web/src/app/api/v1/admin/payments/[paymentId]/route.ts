import { uuidSchema } from "@repo/validation";
import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { paymentId: string };

/** GET /api/v1/admin/payments/{paymentId}: one payment with its webhook events and items. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: ["payments.read_all"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.billingAdmin.getPayment(uuidSchema.parse(params.paymentId)),
      ctx.requestId,
    ),
);
