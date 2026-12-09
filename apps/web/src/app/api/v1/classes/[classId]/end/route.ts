import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** POST /api/v1/classes/{classId}/end: end the class for everyone and record attendance (hosts). */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: ["classes.manage_assigned"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.end(actorOf(ctx), uuidSchema.parse(params.classId), ctx.meta),
      ctx.requestId,
    ),
);
