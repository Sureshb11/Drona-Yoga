import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** GET /api/v1/classes/{classId}: the class and what the caller may do in it right now. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.get(actorOf(ctx), uuidSchema.parse(params.classId)),
      ctx.requestId,
    ),
);
