import { muteMemberRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string; userId: string };

/** POST /api/v1/batches/{batchId}/members/{userId}/mute: stop a member posting for a while (moderators). */
export const POST = apiRoute<typeof muteMemberRequestSchema, undefined, Params>(
  { auth: ["messages.moderate"], body: muteMemberRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.mute(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        uuidSchema.parse(params.userId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);

/** DELETE /api/v1/batches/{batchId}/members/{userId}/mute: unmute (moderators). */
export const DELETE = apiRoute<undefined, undefined, Params>(
  { auth: ["messages.moderate"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.mute(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        uuidSchema.parse(params.userId),
        null,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
