import { participantActionRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string; userId: string };

/**
 * POST /api/v1/classes/{classId}/participants/{userId}: a host action on one student (mute,
 * lower hand, remove, readmit, allow or revoke camera, microphone and screen share).
 */
export const POST = apiRoute<typeof participantActionRequestSchema, undefined, Params>(
  { auth: ["classes.manage_assigned"], body: participantActionRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.participantAction(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        uuidSchema.parse(params.userId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
