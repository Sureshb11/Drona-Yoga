import { updatePlanRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { planId: string };

/** PATCH /api/v1/admin/plans/{planId}: price, duration, features or active flag. Audit logged. */
export const PATCH = apiRoute<typeof updatePlanRequestSchema, undefined, Params>(
  { auth: ["plans.manage"], body: updatePlanRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.billingAdmin.updatePlan(
        actorOf(ctx),
        uuidSchema.parse(params.planId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
