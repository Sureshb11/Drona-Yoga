import { isAppError, WebhookVerificationError } from "@repo/core";
import { connection } from "next/server";
import { getCore } from "@/server/core";
import { getRequestId, jsonData, jsonError } from "@/server/http";
import { reportFailure } from "@/server/monitoring";

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * POST /api/v1/webhooks/livekit: room, participant and egress events from LiveKit Cloud.
 * The Authorization header must be a JWT signed with our API secret whose sha256 claim matches
 * the raw body; anything else is refused before it is parsed. Each event id is processed once.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const requestId = getRequestId(request);
  try {
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return jsonError("VALIDATION_FAILED", "Payload too large.", requestId);
    }
    const authorization =
      request.headers.get("authorization") ?? request.headers.get("authorize") ?? null;
    const classroom = getCore().classroom;
    const event = await classroom.verifyWebhook(body, authorization);
    return jsonData(await classroom.handleWebhook(event), requestId);
  } catch (error) {
    if (error instanceof WebhookVerificationError) {
      return jsonError("UNAUTHENTICATED", "Invalid webhook signature.", requestId);
    }
    if (isAppError(error)) return jsonError(error.code, error.message, requestId);
    // LiveKit retries failed deliveries; the event id keeps the retry idempotent.
    reportFailure("livekit-webhook", requestId, error);
    return jsonError("INTERNAL_ERROR", "Webhook processing failed.", requestId);
  }
}
