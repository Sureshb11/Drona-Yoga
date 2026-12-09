import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/**
 * POST /api/v1/classes/{classId}/join: a short-lived LiveKit token for this class. The server
 * checks subscription, enrolment, mode, add-on and class status before minting it.
 */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: ["classes.join"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.join(actorOf(ctx), uuidSchema.parse(params.classId), ctx.meta),
      ctx.requestId,
    ),
);
