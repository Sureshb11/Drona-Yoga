"use client";

import { ErrorState } from "@/components/common/error-state";

/** Segment-level error boundary body: keeps the app shell and offers a retry. */
export function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="grid place-items-center py-16">
      <ErrorState digest={error.digest} onRetry={reset} />
    </div>
  );
}
