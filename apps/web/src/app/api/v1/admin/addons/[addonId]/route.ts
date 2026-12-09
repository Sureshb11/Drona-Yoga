import { updateAddonRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { addonId: string };

/** PATCH /api/v1/admin/addons/{addonId}: price, text, order or active flag. Audit logged. */
export const PATCH = apiRoute<typeof updateAddonRequestSchema, undefined, Params>(
  { auth: ["plans.manage"], body: updateAddonRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.billingAdmin.updateAddon(
        actorOf(ctx),
        uuidSchema.parse(params.addonId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
