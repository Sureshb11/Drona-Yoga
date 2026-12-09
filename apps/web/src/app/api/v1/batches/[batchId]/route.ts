import { updateBatchRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}: one batch, if the caller is a member or an admin. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.get(actorOf(ctx), uuidSchema.parse(params.batchId)),
      ctx.requestId,
    ),
);

/**
 * PATCH /api/v1/batches/{batchId}: admins change any field; assigned instructors change only the
 * description and posting mode (checked in the core).
 */
export const PATCH = apiRoute<typeof updateBatchRequestSchema, undefined, Params>(
  { auth: "session", body: updateBatchRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.update(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
