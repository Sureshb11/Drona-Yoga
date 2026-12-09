import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/auth/session: the signed-in user, their permissions and session expiry. */
export const GET = apiRoute({ auth: "session" }, async (ctx) =>
  jsonData(await ctx.core.authService.session(actorOf(ctx), ctx.request.headers), ctx.requestId),
);
