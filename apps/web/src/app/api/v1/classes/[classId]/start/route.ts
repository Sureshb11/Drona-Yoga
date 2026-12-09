import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** POST /api/v1/classes/{classId}/start: open the class room (hosts, from 15 minutes before). */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: ["classes.manage_assigned"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.start(actorOf(ctx), uuidSchema.parse(params.classId), ctx.meta),
      ctx.requestId,
    ),
);
