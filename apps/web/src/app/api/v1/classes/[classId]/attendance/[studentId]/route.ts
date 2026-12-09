import { correctAttendanceRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string; studentId: string };

/** PATCH /api/v1/classes/{classId}/attendance/{studentId}: correct one student's attendance (staff, audited). */
export const PATCH = apiRoute<typeof correctAttendanceRequestSchema, undefined, Params>(
  { auth: ["attendance.manage_assigned"], body: correctAttendanceRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.correctAttendance(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        uuidSchema.parse(params.studentId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
