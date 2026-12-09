import { signInRequestSchema } from "@repo/contracts";
import { apiRoute, jsonWithCookies } from "@/server/api";

/**
 * POST /api/v1/auth/sign-in. Web: sets the httpOnly session cookie. Mobile
 * (`x-client-platform: mobile`): returns a signed bearer token in the body instead.
 */
export const POST = apiRoute(
  { auth: "public", body: signInRequestSchema },
  async ({ core, body, meta, requestId, isMobileClient }) => {
    const result = await core.authService.signIn(body, meta, { includeToken: isMobileClient });
    return jsonWithCookies({ data: result.body }, requestId, result.setCookies);
  },
);
