import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** GET /api/v1/plans: active membership plans and add-ons with server prices (public). */
export const GET = apiRoute({ auth: "public" }, async (ctx) =>
  jsonData(await ctx.core.billing.catalog(), ctx.requestId),
);
