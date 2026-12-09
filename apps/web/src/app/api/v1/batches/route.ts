import { createBatchRequestSchema, listBatchesQuerySchema } from "@repo/contracts";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData, jsonPage } from "@/server/http";

/** GET /api/v1/batches: batches the caller can see (admins: all; instructors: assigned; students: enrolled). */
export const GET = apiRoute({ auth: "session", query: listBatchesQuerySchema }, async (ctx) =>
  jsonPage(await ctx.core.batches.list(actorOf(ctx), ctx.query), ctx.requestId),
);

/** POST /api/v1/batches: create a batch (admin). */
export const POST = apiRoute(
  { auth: ["batches.manage"], body: createBatchRequestSchema },
  async (ctx) =>
    jsonData(await ctx.core.batches.create(actorOf(ctx), ctx.body, ctx.meta), ctx.requestId, 201),
);
