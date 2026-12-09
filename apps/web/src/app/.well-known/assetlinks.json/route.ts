import { connection } from "next/server";
import { serverEnv } from "@/env/server";

/**
 * Android App Links: lets the Android app open https://<this site>/student/… links without a
 * chooser. Served only when MOBILE_ANDROID_PACKAGE and MOBILE_ANDROID_CERT_SHA256 are set.
 */
export async function GET(): Promise<Response> {
  await connection();
  const { MOBILE_ANDROID_PACKAGE, MOBILE_ANDROID_CERT_SHA256 } = serverEnv;
  if (!MOBILE_ANDROID_PACKAGE || !MOBILE_ANDROID_CERT_SHA256) {
    return new Response("Not found", { status: 404 });
  }
  return Response.json(
    [
      {
        relation: ["delegate_permission/common.handle_all_urls"],
        target: {
          namespace: "android_app",
          package_name: MOBILE_ANDROID_PACKAGE,
          sha256_cert_fingerprints: MOBILE_ANDROID_CERT_SHA256.split(",").map((f) => f.trim()),
        },
      },
    ],
    { headers: { "cache-control": "public, max-age=3600" } },
  );
}
