"use client";

import { ErrorState } from "@/components/common/error-state";

export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main id="main-content" className="grid flex-1 place-items-center px-6 py-24">
      <ErrorState digest={error.digest} onRetry={reset} />
    </main>
  );
}
