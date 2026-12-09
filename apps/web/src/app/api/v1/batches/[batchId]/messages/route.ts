import { listGroupMessagesQuerySchema, postGroupMessageRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData, jsonPage } from "@/server/http";

type Params = { batchId: string };

/** GET /api/v1/batches/{batchId}/messages: message history, newest first (cursor paging). */
export const GET = apiRoute<undefined, typeof listGroupMessagesQuerySchema, Params>(
  { auth: "session", query: listGroupMessagesQuerySchema },
  async (ctx, params) =>
    jsonPage(
      await ctx.core.groups.messages(actorOf(ctx), uuidSchema.parse(params.batchId), ctx.query),
      ctx.requestId,
    ),
);

/** POST /api/v1/batches/{batchId}/messages: send a message (text, reply and/or uploaded attachments). */
export const POST = apiRoute<typeof postGroupMessageRequestSchema, undefined, Params>(
  { auth: "session", body: postGroupMessageRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.groups.post(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
      201,
    ),
);
