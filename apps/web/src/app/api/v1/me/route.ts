import { updateMeRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/me: the caller's account, profile and role details. */
export const GET = apiRoute({ auth: ["profile.read_own"] }, async (ctx) =>
  jsonData(await ctx.core.me.get(actorOf(ctx)), ctx.requestId),
);

/** PATCH /api/v1/me: updates the caller's own profile (only provided fields). */
export const PATCH = apiRoute(
  { auth: ["profile.update_own"], body: updateMeRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.me.update(actorOf(ctx), ctx.body, ctx.meta), ctx.requestId),
);
