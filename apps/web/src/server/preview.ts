import "server-only";
import { notFound, redirect } from "next/navigation";
import { serverEnv } from "@/env/server";

/** True when the role-area previews (development data, no auth) may be shown. */
export const isUiPreviewEnabled = serverEnv.UI_PREVIEW ?? serverEnv.APP_ENV !== "production";

/**
 * Hides a /student, /instructor or /admin page that still renders development data. Call it at the
 * top of each such page (not in the area layouts: the pages on live data must stay reachable).
 * Outside the preview the page answers 404, or redirects to `fallback` when given (the area
 * dashboards send people to the area's first live page).
 */
export function requireUiPreview(fallback?: string): void {
  if (isUiPreviewEnabled) return;
  if (fallback) redirect(fallback);
  notFound();
}
