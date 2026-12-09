import { recordingRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** POST /api/v1/classes/{classId}/recording: start or stop recording a Premium class (hosts). */
export const POST = apiRoute<typeof recordingRequestSchema, undefined, Params>(
  { auth: ["classes.manage_assigned"], body: recordingRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.recording(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
