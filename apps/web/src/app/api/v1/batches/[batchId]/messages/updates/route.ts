import { connection } from "next/server";
import { groupUpdatesQuerySchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** The long poll waits up to 25 s; leave headroom for the platform's request limit. */
export const maxDuration = 60;

/**
 * GET /api/v1/batches/{batchId}/messages/updates?since=…&wait=true: the realtime feed (long
 * polling, DECISIONS.md D-36). Holds the request open until something changes or the wait ends,
 * and stops early when the client disconnects.
 */
export const GET = apiRoute<undefined, typeof groupUpdatesQuerySchema, Params>(
  { auth: "session", query: groupUpdatesQuerySchema },
  async (ctx, params) => {
    await connection();
    return jsonData(
      await ctx.core.groups.updates(
        actorOf(ctx),
        uuidSchema.parse(params.batchId),
        ctx.query,
        ctx.request.signal,
      ),
      ctx.requestId,
    );
  },
);
