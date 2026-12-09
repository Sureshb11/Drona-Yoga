"use client";

import { useState } from "react";
import { ApiError, createApiClient } from "@repo/api-client";
import { Button } from "@/components/ui/button";

// Same-origin client: the web app calls the same /api/v1 contract as the mobile app.
const api = createApiClient({ baseUrl: "" });

type Status =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; version: string; time: string }
  | { state: "error"; message: string };

/** Verifies the end-to-end path: UI → api-client → /api/v1/health → contracts validation. */
export function ApiStatus() {
  const [status, setStatus] = useState<Status>({ state: "idle" });

  async function check() {
    setStatus({ state: "loading" });
    try {
      const health = await api.health();
      setStatus({ state: "ok", version: health.version, time: health.time });
    } catch (error) {
      setStatus({
        state: "error",
        message: error instanceof ApiError ? `${error.code}: ${error.message}` : "Unknown error",
      });
    }
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <Button onClick={check} disabled={status.state === "loading"}>
        {status.state === "loading" ? "Checking…" : "Check API health"}
      </Button>
      <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
        {status.state === "ok" && `API is healthy (version ${status.version}, ${status.time}).`}
        {status.state === "error" && `API check failed: ${status.message}`}
        {status.state === "idle" && "Calls GET /api/v1/health through the shared API client."}
      </p>
    </div>
  );
}
