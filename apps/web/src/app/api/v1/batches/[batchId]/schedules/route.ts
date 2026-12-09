import { createScheduleRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/schedules: recurring schedule rules. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.schedules(actorOf(ctx), uuidSchema.parse(params.batchId)),
      ctx.requestId,
    ),
);

/** POST /api/v1/batches/{batchId}/schedules: add a rule and generate its upcoming sessions (staff). */
export const POST = apiRoute<typeof createScheduleRequestSchema, undefined, Params>(
  { auth: "session", body: createScheduleRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.createSchedule(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
      201,
    ),
);
