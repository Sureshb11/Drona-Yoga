import { endScheduleRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string; scheduleId: string };

/** PATCH /api/v1/batches/{batchId}/schedules/{scheduleId}: end a rule; later sessions are cancelled. */
export const PATCH = apiRoute<typeof endScheduleRequestSchema, undefined, Params>(
  { auth: "session", body: endScheduleRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.endSchedule(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        uuidSchema.parse(params.scheduleId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
