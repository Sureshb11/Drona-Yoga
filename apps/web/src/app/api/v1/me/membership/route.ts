import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/**
 * GET /api/v1/me/membership: the caller's plan, renewals, add-ons, entitlements and the add-ons
 * they can buy now. Computed on the server from the database; for display only.
 */
export const GET = apiRoute({ auth: ["subscriptions.read_own"] }, async (ctx) =>
  jsonData(await ctx.core.billing.membership(actorOf(ctx)), ctx.requestId),
);
