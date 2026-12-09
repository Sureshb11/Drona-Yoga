import { markGroupReadRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** POST /api/v1/batches/{batchId}/messages/read: move the caller's read marker forward. */
export const POST = apiRoute<typeof markGroupReadRequestSchema, undefined, Params>(
  { auth: "session", body: markGroupReadRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.markRead(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.body),
      ctx.requestId,
    ),
);
