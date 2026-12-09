import { pingDatabase } from "@repo/db";
import type { ReadinessResponse } from "@repo/contracts";
import { connection } from "next/server";
import { serverEnv } from "@/env/server";
import { getDatabaseHandle } from "@/server/core";
import { getRequestId, jsonData, jsonError } from "@/server/http";
import { reportFailure } from "@/server/monitoring";

/**
 * GET /api/v1/health/ready: readiness probe for uptime monitoring. 200 when the configuration is
 * valid and the database answers; otherwise 503 naming the failed check (details stay in the logs
 * and Sentry under the request id).
 */
export async function GET(request: Request) {
  await connection();
  const requestId = getRequestId(request);
  let check: "config" | "database" = "config";
  try {
    const handle = getDatabaseHandle();
    check = "database";
    await pingDatabase(handle);
  } catch (error) {
    reportFailure("api", requestId, error);
    return jsonError("SERVICE_UNAVAILABLE", `Not ready: ${check} check failed.`, requestId, {
      check,
    });
  }
  const body: ReadinessResponse = {
    status: "ready",
    version: serverEnv.APP_VERSION,
    checks: { config: "ok", database: "ok" },
  };
  return jsonData(body, requestId);
}
