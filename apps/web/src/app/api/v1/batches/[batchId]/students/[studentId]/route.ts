import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string; studentId: string };

/** DELETE /api/v1/batches/{batchId}/students/{studentId}: remove a student (kept in history). */
export const DELETE = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) => {
    await ctx.core.batches.removeStudent(
      actorOf(ctx),
      uuidSchema.parse(params.batchId),
      uuidSchema.parse(params.studentId),
      ctx.meta,
    );
    return jsonData({ message: "The student was removed from the batch." }, ctx.requestId);
  },
);
