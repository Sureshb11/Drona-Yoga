import { updateAnnouncementRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string; announcementId: string };

/** PATCH /api/v1/batches/{batchId}/announcements/{announcementId}: pin or unpin (staff). */
export const PATCH = apiRoute<typeof updateAnnouncementRequestSchema, undefined, Params>(
  { auth: ["announcements.publish"], body: updateAnnouncementRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.updateAnnouncement(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        uuidSchema.parse(params.announcementId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
