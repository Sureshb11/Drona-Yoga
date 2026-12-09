import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { userId: string };

/** POST /api/v1/admin/users/{userId}/invite: resend a pending invite; the old link stops working. */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: ["users.manage"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.users.resendInvite(actorOf(ctx), uuidSchema.parse(params.userId), ctx.meta),
      ctx.requestId,
    ),
);
