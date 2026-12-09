import { expoPushTokenSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { token: string };

/** DELETE /api/v1/me/push-tokens/{token}: stop pushes to this device (before signing out). */
export const DELETE = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) =>
    jsonData(
      await ctx.core.notifications.unregisterToken(
        actorOf(ctx),
        expoPushTokenSchema.parse(decodeURIComponent(params.token)),
      ),
      ctx.requestId,
    ),
);
