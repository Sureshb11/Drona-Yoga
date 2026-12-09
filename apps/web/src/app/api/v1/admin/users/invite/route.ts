import { inviteUserRequestSchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/admin/users/invite: create an instructor and email a set-password link (super admin). */
export const POST = apiRoute(
  { auth: ["users.manage"], body: inviteUserRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.users.invite(actorOf(ctx), ctx.body, ctx.meta), ctx.requestId, 201),
);
