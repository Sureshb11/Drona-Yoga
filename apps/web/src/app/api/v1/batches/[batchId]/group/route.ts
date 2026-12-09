import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/group: group header, the caller's permissions and pinned announcements. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.detail(actorOf(ctx), uuidSchema.parse(params.batchId)),
      ctx.requestId,
    ),
);
