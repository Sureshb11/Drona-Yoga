import { cronRoute } from "@/server/cron";

/** Daily job: extends every active batch's sessions to the rolling 28-day window. Idempotent. */
const handle = cronRoute("Session generation failed.", (core) =>
  core.batches.generateUpcomingSessions(),
);

export const GET = handle;
export const POST = handle;
