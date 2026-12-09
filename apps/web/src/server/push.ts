import "server-only";
import type { Core } from "@repo/core";
import { after } from "next/server";

/**
 * Sends queued notifications as pushes once the response is out (best effort; the
 * notifications cron is the fallback). Outside a request scope (tests, scripts) it runs now.
 */
export function schedulePushDispatch(core: Core): void {
  const task = async () => {
    try {
      await core.notifications.dispatch();
    } catch (error) {
      console.warn("[push] dispatch failed; the notifications cron will retry", error);
    }
  };
  try {
    after(task);
  } catch {
    void task();
  }
}
