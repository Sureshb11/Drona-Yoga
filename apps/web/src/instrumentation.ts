import * as Sentry from "@sentry/nextjs";

export async function register() {
  // Only the Node.js runtime is used (no Edge routes).
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./sentry.server.config");
}

// Errors Next.js catches itself (rendering, server actions). API failures are reported by
// src/server/monitoring.ts, because route handlers answer them with the error envelope.
export const onRequestError = Sentry.captureRequestError;
