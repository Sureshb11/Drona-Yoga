import "server-only";
import { timingSafeEqual } from "node:crypto";
import type { Core } from "@repo/core";
import { connection } from "next/server";
import { serverEnv } from "@/env/server";
import { getCore } from "./core";
import { getRequestId, jsonData, jsonError } from "./http";
import { schedulePushDispatch } from "./push";
import { reportFailure } from "./monitoring";

function authorized(request: Request): boolean {
  const secret = serverEnv.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/**
 * A scheduled job under /api/v1/internal/cron. Vercel Cron calls it with GET (or POST) and
 * `Authorization: Bearer $CRON_SECRET`, compared in constant time. Without the secret, or with a
 * wrong one, the route answers 404. Notifications the job queues are pushed after it answers.
 */
export function cronRoute(failure: string, run: (core: Core) => Promise<unknown>) {
  return async (request: Request): Promise<Response> => {
    await connection();
    const requestId = getRequestId(request);
    if (!authorized(request)) return jsonError("NOT_FOUND", "Not found.", requestId);
    try {
      const core = getCore();
      const result = await run(core);
      schedulePushDispatch(core);
      return jsonData(result, requestId);
    } catch (error) {
      reportFailure("cron", requestId, error);
      return jsonError("INTERNAL_ERROR", failure, requestId);
    }
  };
}
