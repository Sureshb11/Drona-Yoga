import { resetPasswordRequestSchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/auth/reset-password: sets a new password and signs out every session. */
export const POST = apiRoute(
  { auth: "public", body: resetPasswordRequestSchema },
  async ({ core, body, meta, requestId }) =>
    jsonData(await core.authService.resetPassword(body.token, body.password, meta), requestId),
);
