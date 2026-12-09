import { listSessionsQuerySchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/sessions: class sessions in a date range (at most 92 days). */
export const GET = apiRoute<undefined, typeof listSessionsQuerySchema, Params>(
  { auth: "session", query: listSessionsQuerySchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.sessions(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.query),
      ctx.requestId,
    ),
);
