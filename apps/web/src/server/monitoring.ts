import "server-only";
import * as Sentry from "@sentry/nextjs";

export type FailureArea = "api" | "cron" | "livekit-webhook" | "razorpay-webhook";

/**
 * An unexpected server failure: logged with its request id and sent to Sentry (when configured),
 * tagged so the id in the user's error message finds the report. Expected errors (validation,
 * permissions, not found) are answered normally and never reported.
 */
export function reportFailure(area: FailureArea, requestId: string, error: unknown): void {
  console.error(`[${area}] request ${requestId} failed`, error);
  Sentry.withScope((scope) => {
    scope.setTag("area", area);
    scope.setTag("request_id", requestId);
    Sentry.captureException(error);
  });
}
