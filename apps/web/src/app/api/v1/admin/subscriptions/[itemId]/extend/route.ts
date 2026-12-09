import { extendSubscriptionRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { itemId: string };

/** POST /api/v1/admin/subscriptions/{itemId}/extend: add days, with a reason. Audit logged. */
export const POST = apiRoute<typeof extendSubscriptionRequestSchema, undefined, Params>(
  { auth: ["subscriptions.manage"], body: extendSubscriptionRequestSchema },
  async (ctx, params) =>
    jsonData(
      {
        items: await ctx.core.billingAdmin.extend(
          actorOf(ctx),
          uuidSchema.parse(params.itemId),
          ctx.body,
          ctx.meta,
        ),
      },
      ctx.requestId,
    ),
);
