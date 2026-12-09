import { updateUserRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { userId: string };

/** GET /api/v1/admin/users/{userId} (admin). */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: ["users.read"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.users.get(actorOf(ctx), uuidSchema.parse(params.userId)),
      ctx.requestId,
    ),
);

/** PATCH /api/v1/admin/users/{userId}: change role and/or status, with a reason (audited). */
export const PATCH = apiRoute<typeof updateUserRequestSchema, undefined, Params>(
  { auth: ["users.manage"], body: updateUserRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.users.update(
        actorOf(ctx),
        uuidSchema.parse(params.userId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
