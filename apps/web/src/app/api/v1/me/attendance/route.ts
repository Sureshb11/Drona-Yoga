import { listMyAttendanceQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

/** GET /api/v1/me/attendance: the caller's attendance, newest class first, with a summary. */
export const GET = apiRoute(
  { auth: ["attendance.read_own"], query: listMyAttendanceQuerySchema },
  async (ctx) =>
    jsonPage(await ctx.core.classroom.myAttendance(actorOf(ctx), ctx.query), ctx.requestId),
);
