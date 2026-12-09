import { cronRoute } from "@/server/cron";

/**
 * Scheduled job (every 1–5 minutes): pushes notifications that the after-response dispatch missed.
 * At most once per notification. Off without CRON_SECRET.
 */
const handle = cronRoute("Push dispatch failed.", (core) => core.notifications.dispatch());

export const GET = handle;
export const POST = handle;
