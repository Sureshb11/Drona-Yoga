import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string; messageId: string };

/** DELETE /api/v1/batches/{batchId}/messages/{messageId}: delete your own message, or moderate. */
export const DELETE = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.remove(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        uuidSchema.parse(params.messageId),
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
