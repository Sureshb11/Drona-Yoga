import { listNotificationsQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonPage } from "@/server/http";

/** GET /api/v1/me/notifications: the caller's inbox, newest first, with the unread count. */
export const GET = apiRoute(
  { auth: "session", query: listNotificationsQuerySchema },
  async (ctx) => {
    const { data, nextCursor, unreadCount } = await ctx.core.notifications.list(
      actorOf(ctx),
      ctx.query,
    );
    return jsonPage({ data, page: { nextCursor }, unreadCount }, ctx.requestId);
  },
);
