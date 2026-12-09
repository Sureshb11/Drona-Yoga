import { ApiError } from "@repo/api-client";

export interface UserFacingError {
  title: string;
  description: string;
  /** Whether trying again can help (network blips, server hiccups, rate limits). */
  retryable: boolean;
}

/**
 * Turns any thrown value into a message that is safe to show: no stack traces, no raw server
 * text for unexpected failures. The request id is included so support can trace an incident.
 */
export function describeError(error: unknown): UserFacingError {
  if (!(error instanceof ApiError)) {
    return { title: "Something went wrong", description: "Please try again.", retryable: true };
  }
  const ref = error.requestId ? ` (ref ${error.requestId.slice(0, 8)})` : "";
  switch (error.code) {
    case "NETWORK_ERROR":
      return {
        title: "You're offline",
        description: "We couldn't reach the server. Check your connection and try again.",
        retryable: true,
      };
    case "RATE_LIMITED":
      return {
        title: "Too many attempts",
        description: "Please wait a moment before trying again.",
        retryable: true,
      };
    case "UNAUTHENTICATED":
      return { title: "Please sign in", description: "Your session has ended.", retryable: false };
    case "FORBIDDEN":
      return {
        title: "Not available",
        description: "Your account doesn't have access to this.",
        retryable: false,
      };
    case "NOT_FOUND":
      return {
        title: "Not found",
        description: "This item is no longer available.",
        retryable: false,
      };
    case "VALIDATION_FAILED":
      return { title: "Check your details", description: error.message, retryable: false };
    case "EMAIL_NOT_VERIFIED":
      return { title: "Verify your email", description: error.message, retryable: false };
    case "SUBSCRIPTION_REQUIRED":
      return { title: "Subscription needed", description: error.message, retryable: false };
    // The server's own messages for these are written for people, never internals.
    case "CONFLICT":
    case "BUSINESS_RULE_VIOLATION":
      return { title: "Can't do that", description: error.message, retryable: false };
    case "SERVICE_UNAVAILABLE":
      return { title: "Not available yet", description: error.message, retryable: true };
    default:
      return {
        title: "Something went wrong",
        description: `Please try again in a moment${ref}.`,
        retryable: true,
      };
  }
}
