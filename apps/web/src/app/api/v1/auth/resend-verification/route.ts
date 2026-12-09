import { emailRequestSchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/auth/resend-verification: same answer whether or not the account exists. */
export const POST = apiRoute(
  { auth: "public", body: emailRequestSchema },
  async ({ core, body, meta, requestId }) =>
    jsonData(await core.authService.resendVerification(body.email, meta), requestId, 202),
);
