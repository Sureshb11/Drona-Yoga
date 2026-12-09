import { connection } from "next/server";
import type { HealthResponse } from "@repo/contracts";
import { serverEnv } from "@/env/server";
import { getRequestId, jsonData } from "@/server/http";

/** GET /api/v1/health: liveness probe for uptime checks and the mobile app. */
export async function GET(request: Request) {
  // Evaluate on every request, never at build time.
  await connection();

  const body: HealthResponse = {
    status: "ok",
    version: serverEnv.APP_VERSION,
    time: new Date().toISOString(),
  };
  return jsonData(body, getRequestId(request));
}
