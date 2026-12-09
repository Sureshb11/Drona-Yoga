import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import { describeError, type UserFacingError } from "@/lib/errors";

export type ApiHealthState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "healthy"; version: string }
  | { status: "failed"; error: UserFacingError };

/** Checks GET /api/v1/health through the shared client (validated against the contract). */
export function useApiHealth() {
  const [state, setState] = useState<ApiHealthState>({ status: "idle" });

  const check = useCallback(async () => {
    setState({ status: "checking" });
    try {
      const health = await api.health();
      setState({ status: "healthy", version: health.version });
    } catch (error) {
      setState({ status: "failed", error: describeError(error) });
    }
  }, []);

  return { state, check };
}
