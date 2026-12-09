import { raiseHandRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** POST /api/v1/classes/{classId}/hand: raise or lower your own hand (students in the room). */
export const POST = apiRoute<typeof raiseHandRequestSchema, undefined, Params>(
  { auth: ["classes.join"], body: raiseHandRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.setHand(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        ctx.body.raised,
      ),
      ctx.requestId,
    ),
);
