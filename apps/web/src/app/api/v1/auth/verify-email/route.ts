import { verifyEmailRequestSchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/auth/verify-email: confirms an email address with the token from the email. */
export const POST = apiRoute(
  { auth: "public", body: verifyEmailRequestSchema },
  async ({ core, body, meta, requestId }) =>
    jsonData(await core.authService.verifyEmail(body.token, meta), requestId),
);
