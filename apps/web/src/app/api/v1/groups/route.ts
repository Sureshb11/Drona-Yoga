import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/groups: the caller's batch groups with last message and unread count. */
export const GET = apiRoute({ auth: "session" }, async (ctx) =>
  jsonData(await ctx.core.groups.list(actorOf(ctx)), ctx.requestId),
);
