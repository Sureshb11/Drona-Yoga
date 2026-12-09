import { markNotificationsReadRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/me/notifications/read: `{ ids }` or `{ all: true }`. Only the caller's own. */
export const POST = apiRoute(
  { auth: "session", body: markNotificationsReadRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.notifications.markRead(actorOf(ctx), ctx.body), ctx.requestId),
);
