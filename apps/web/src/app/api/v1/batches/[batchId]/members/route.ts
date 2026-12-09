import { listBatchMembersQuerySchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/members: the member list (emails and subscription state for staff only). */
export const GET = apiRoute<undefined, typeof listBatchMembersQuerySchema, Params>(
  { auth: "session", query: listBatchMembersQuerySchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.members(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.query),
      ctx.requestId,
    ),
);
