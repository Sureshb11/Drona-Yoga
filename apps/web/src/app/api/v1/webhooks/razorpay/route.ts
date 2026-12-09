import { isAppError, RazorpayWebhookError } from "@repo/core";
import { connection } from "next/server";
import { getCore } from "@/server/core";
import { schedulePushDispatch } from "@/server/push";
import { getRequestId, jsonData, jsonError } from "@/server/http";
import { reportFailure } from "@/server/monitoring";

const MAX_BODY_BYTES = 1024 * 1024;

/**
 * POST /api/v1/webhooks/razorpay: payment, order and refund events from Razorpay.
 * X-Razorpay-Signature must be the HMAC-SHA256 of the exact raw body with the webhook secret;
 * anything else is refused before it is parsed. Each x-razorpay-event-id is processed once.
 */
export async function POST(request: Request): Promise<Response> {
  await connection();
  const requestId = getRequestId(request);
  try {
    const body = await request.text();
    if (body.length > MAX_BODY_BYTES) {
      return jsonError("VALIDATION_FAILED", "Payload too large.", requestId);
    }
    const core = getCore();
    const result = await core.billing.handleWebhook({
      body,
      signature: request.headers.get("x-razorpay-signature"),
      eventId: request.headers.get("x-razorpay-event-id"),
    });
    schedulePushDispatch(core);
    return jsonData(result, requestId);
  } catch (error) {
    if (error instanceof RazorpayWebhookError) {
      return jsonError("UNAUTHENTICATED", "Invalid webhook signature.", requestId);
    }
    if (isAppError(error)) return jsonError(error.code, error.message, requestId);
    // Razorpay retries non-2xx deliveries; the event id keeps the retry idempotent.
    reportFailure("razorpay-webhook", requestId, error);
    return jsonError("INTERNAL_ERROR", "Webhook processing failed.", requestId);
  }
}
