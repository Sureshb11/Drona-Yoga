import { createAnnouncementRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/announcements: the group's announcements, newest first. */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.announcements(actorOf(ctx), uuidSchema.parse(params.batchId)),
      ctx.requestId,
    ),
);

/** POST /api/v1/batches/{batchId}/announcements: publish an announcement and notify members (staff). */
export const POST = apiRoute<typeof createAnnouncementRequestSchema, undefined, Params>(
  { auth: ["announcements.publish"], body: createAnnouncementRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.announce(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
      201,
    ),
);
