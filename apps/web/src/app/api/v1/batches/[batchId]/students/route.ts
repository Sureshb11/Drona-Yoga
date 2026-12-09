import { enrollStudentRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** POST /api/v1/batches/{batchId}/students: enroll a student (admin or assigned instructor; capacity checked). */
export const POST = apiRoute<typeof enrollStudentRequestSchema, undefined, Params>(
  { auth: "session", body: enrollStudentRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.batches.enroll(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body.studentId,
        ctx.meta,
      ),
      ctx.requestId,
      201,
    ),
);
