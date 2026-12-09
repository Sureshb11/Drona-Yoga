import { listUsersQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";

/** GET /api/v1/admin/users: search and filter users (admin). */
export const GET = apiRoute({ auth: ["users.read"], query: listUsersQuerySchema }, async (ctx) => {
  const { data, nextCursor } = await ctx.core.users.list(actorOf(ctx), ctx.query);
  return Response.json(
    { data, page: { nextCursor } },
    { headers: { "cache-control": "no-store" } },
  );
});
