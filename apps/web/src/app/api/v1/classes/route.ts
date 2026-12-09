import { listClassesQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/classes: classes across the caller's batches (default: yesterday to two weeks ahead). */
export const GET = apiRoute<undefined, typeof listClassesQuerySchema>(
  { auth: "session", query: listClassesQuerySchema },
  async (ctx) => jsonData(await ctx.core.classroom.list(actorOf(ctx), ctx.query), ctx.requestId),
);
