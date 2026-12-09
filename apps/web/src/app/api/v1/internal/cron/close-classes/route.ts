import { cronRoute } from "@/server/cron";

/**
 * Scheduled job: ends classes still live 30 minutes after their scheduled end (closes the
 * LiveKit room, stops recording, records attendance). Idempotent. Off without CRON_SECRET.
 */
const handle = cronRoute("Closing overdue classes failed.", (core) =>
  core.classroom.closeOverdue(),
);

export const GET = handle;
export const POST = handle;
