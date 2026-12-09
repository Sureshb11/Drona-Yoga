import { apiRoute, jsonWithCookies } from "@/server/api";

/** POST /api/v1/auth/sign-out: ends the current session (cookie or bearer) and clears the cookie. */
export const POST = apiRoute({ auth: "session" }, async ({ core, request, requestId }) => {
  const { setCookies } = await core.authService.signOut(request.headers);
  return jsonWithCookies({ data: { message: "You have been signed out." } }, requestId, setCookies);
});
