import { connection } from "next/server";
import { serverEnv } from "@/env/server";

/**
 * Apple universal links: lets the iOS app open https://<this site>/student/… links and the
 * email-verification and password-reset links. Served only
 * when APPLE_TEAM_ID and MOBILE_IOS_BUNDLE_ID are set (404 otherwise). The app maps each web path
 * to its own screen (apps/mobile/src/app/+native-intent.tsx).
 */
export async function GET(): Promise<Response> {
  await connection();
  const { APPLE_TEAM_ID, MOBILE_IOS_BUNDLE_ID } = serverEnv;
  if (!APPLE_TEAM_ID || !MOBILE_IOS_BUNDLE_ID) return new Response("Not found", { status: 404 });
  return Response.json(
    {
      applinks: {
        details: [
          {
            appIDs: [`${APPLE_TEAM_ID}.${MOBILE_IOS_BUNDLE_ID}`],
            components: [
              { "/": "/student/*", comment: "Student area" },
              { "/": "/verify-email", comment: "Email verification link" },
              { "/": "/reset-password", comment: "Password reset link" },
            ],
          },
        ],
      },
    },
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
