import { setBatchInstructorsRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** PUT /api/v1/batches/{batchId}/instructors: replace the primary and assistant instructors (admin). */
export const PUT = apiRoute<typeof setBatchInstructorsRequestSchema, undefined, Params>(
  { auth: ["batches.manage"], body: setBatchInstructorsRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.setInstructors(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
