import { cronRoute } from "@/server/cron";

/**
 * Scheduled job (every 15 minutes is enough): expires ended plans, settles orders Razorpay
 * captured that we never heard about, closes abandoned checkouts and queues renewal reminders.
 * Idempotent. Off without CRON_SECRET.
 */
const handle = cronRoute("Billing maintenance failed.", (core) => core.billing.runMaintenance());

export const GET = handle;
export const POST = handle;
