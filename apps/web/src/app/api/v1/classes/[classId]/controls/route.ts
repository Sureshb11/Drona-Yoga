import { classControlRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** POST /api/v1/classes/{classId}/controls: lock, mute all, lower all hands, spotlight (hosts). */
export const POST = apiRoute<typeof classControlRequestSchema, undefined, Params>(
  { auth: ["classes.manage_assigned"], body: classControlRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.control(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
