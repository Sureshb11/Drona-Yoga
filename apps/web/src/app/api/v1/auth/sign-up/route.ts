import { signUpRequestSchema } from "@repo/contracts";
import { apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

/** POST /api/v1/auth/sign-up: creates a student account and emails a confirmation link. */
export const POST = apiRoute(
  { auth: "public", body: signUpRequestSchema },
  async ({ core, body, meta, requestId }) => {
    const { acceptTerms: _accepted, ...input } = body;
    return jsonData(await core.authService.signUp(input, meta), requestId, 202);
  },
);
