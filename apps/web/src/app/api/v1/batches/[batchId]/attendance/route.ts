import { batchAttendanceQuerySchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/attendance: attendance per session and student (staff). */
export const GET = apiRoute<undefined, typeof batchAttendanceQuerySchema, Params>(
  { auth: "session", query: batchAttendanceQuerySchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.attendance(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.query),
      ctx.requestId,
    ),
);
