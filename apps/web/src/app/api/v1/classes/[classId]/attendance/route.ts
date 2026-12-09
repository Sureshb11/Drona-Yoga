import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** GET /api/v1/classes/{classId}/attendance: who attended (staff; live until the class ends). */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: ["attendance.manage_assigned"] },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.attendance(actorOf(ctx), uuidSchema.parse(params.classId)),
      ctx.requestId,
    ),
);
