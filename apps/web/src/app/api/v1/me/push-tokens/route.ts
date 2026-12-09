import { registerPushTokenRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/**
 * POST /api/v1/me/push-tokens: registers this device for push notifications. The token is bound
 * to the caller's session, so pushes stop when the session ends.
 */
export const POST = apiRoute(
  { auth: "session", body: registerPushTokenRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.notifications.registerToken(actorOf(ctx), ctx.body), ctx.requestId),
);
