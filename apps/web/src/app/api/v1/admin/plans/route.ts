import { createPlanRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/admin/plans: every plan, including inactive ones, with current holders. */
export const GET = apiRoute({ auth: ["plans.manage"] }, async (ctx) =>
  jsonData(await ctx.core.billingAdmin.listPlans(), ctx.requestId),
);

/** POST /api/v1/admin/plans: a new base plan. Audit logged. */
export const POST = apiRoute(
  { auth: ["plans.manage"], body: createPlanRequestSchema },
  async (ctx) =>
    jsonData(
      await ctx.core.billingAdmin.createPlan(actorOf(ctx), ctx.body, ctx.meta),
      ctx.requestId,
      201,
    ),
);
