import { batchHistoryQuerySchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/history: the batch's audit trail, newest first (staff). */
export const GET = apiRoute<undefined, typeof batchHistoryQuerySchema, Params>(
  { auth: "session", query: batchHistoryQuerySchema },
  async (ctx, params) =>
    jsonPage(
      await ctx.core.batches.history(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.query),
      ctx.requestId,
    ),
);
