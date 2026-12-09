/**
 * Visual tone and label for every entity status (subscriptions, payments, enrollments, sessions,
 * attendance, users). Shared so web and mobile badges always agree. Tone is never the only
 * signal: badges also render the label.
 */
export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "live";

const TONE_BY_STATUS: Record<string, StatusTone> = {
  active: "success",
  captured: "success",
  paid: "success",
  present: "success",
  completed: "success",
  invited: "info",
  scheduled: "info",
  requested: "warning",
  pending: "warning",
  pending_payment: "warning",
  grace: "warning",
  partial: "warning",
  draft: "warning",
  excused: "neutral",
  failed: "danger",
  expired: "danger",
  absent: "danger",
  suspended: "danger",
  cancelled: "danger",
  refunded: "neutral",
  archived: "neutral",
  removed: "neutral",
  left: "neutral",
  live: "live",
};

export function statusTone(status: string): StatusTone {
  return TONE_BY_STATUS[status] ?? "neutral";
}

/** Sentence-case label for a status value, e.g. "pending_payment" → "Pending payment". */
export function statusLabel(status: string): string {
  if (status === "live") return "Live now";
  const text = status.replace(/[_.]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
