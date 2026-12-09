import { createAddonRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/admin/addons: every add-on, including inactive ones, with current holders. */
export const GET = apiRoute({ auth: ["plans.manage"] }, async (ctx) =>
  jsonData(await ctx.core.billingAdmin.listAddons(), ctx.requestId),
);

/** POST /api/v1/admin/addons: a new add-on granting one entitlement. Audit logged. */
export const POST = apiRoute(
  { auth: ["plans.manage"], body: createAddonRequestSchema },
  async (ctx) =>
    jsonData(
      await ctx.core.billingAdmin.createAddon(actorOf(ctx), ctx.body, ctx.meta),
      ctx.requestId,
      201,
    ),
);
