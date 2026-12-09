/**
 * Production configuration check: what must be set before real users arrive (errors) and which
 * optional features would silently stay off (warnings). Used when the server starts with
 * APP_ENV=production, and by `pnpm --filter web env:check` before a deploy. Values are only ever
 * tested, never returned or logged.
 */

export type EnvRecord = Record<string, string | undefined>;

export interface ConfigReport {
  errors: string[];
  warnings: string[];
}

const set = (env: EnvRecord, name: string) => Boolean(env[name]?.trim());

function allOrNone(env: EnvRecord, names: string[], feature: string, errors: string[]): boolean {
  const present = names.filter((n) => set(env, n));
  if (present.length > 0 && present.length < names.length) {
    errors.push(
      `${feature}: set all of ${names.join(", ")} (missing ${names.filter((n) => !set(env, n)).join(", ")}).`,
    );
  }
  return present.length === names.length;
}

export function checkProductionConfig(env: EnvRecord): ConfigReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  const appUrl = env.NEXT_PUBLIC_APP_URL?.trim();
  let url: URL | null = null;
  try {
    url = appUrl ? new URL(appUrl) : null;
  } catch {
    url = null;
  }
  if (!url || url.protocol !== "https:" || /^(localhost|127\.|\[::1\])/.test(url.hostname)) {
    errors.push(
      "NEXT_PUBLIC_APP_URL must be the public https:// address (email links and CSRF checks use it).",
    );
  }

  const db = env.DATABASE_URL?.trim() ?? "";
  if (!/^postgres(ql)?:\/\//.test(db)) {
    errors.push("DATABASE_URL must be the Neon pooled connection string (postgres://…).");
  }
  if (!set(env, "BETTER_AUTH_SECRET") || (env.BETTER_AUTH_SECRET ?? "").length < 32) {
    errors.push("BETTER_AUTH_SECRET must be at least 32 random characters.");
  }
  if (!set(env, "RESEND_API_KEY") || !set(env, "EMAIL_FROM")) {
    errors.push(
      "RESEND_API_KEY and EMAIL_FROM are required: sign-up verification and password reset send email.",
    );
  }
  if (!set(env, "CRON_SECRET") || (env.CRON_SECRET ?? "").length < 32) {
    errors.push(
      "CRON_SECRET (32+ characters) is required: without it the scheduled jobs answer 404 and subscriptions never expire.",
    );
  }

  if (
    !allOrNone(env, ["LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET"], "LiveKit", errors)
  ) {
    if (!errors.some((e) => e.startsWith("LiveKit"))) {
      errors.push("LiveKit is required: set LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET.");
    }
  }

  const razorpay = ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"];
  if (allOrNone(env, razorpay, "Razorpay", errors)) {
    if (!env.RAZORPAY_KEY_ID!.trim().startsWith("rzp_live_")) {
      errors.push(
        "RAZORPAY_KEY_ID must be a live-mode key (rzp_live_…) in production; test keys take no real payments.",
      );
    }
  } else if (!errors.some((e) => e.startsWith("Razorpay"))) {
    // Allowed for now (D-57): payments are taken outside the app and admins grant memberships.
    warnings.push(
      "Razorpay isn't set: online checkout is off, so admins activate memberships with grants.",
    );
  }

  const storage = [
    "STORAGE_S3_ENDPOINT",
    "STORAGE_S3_BUCKET",
    "STORAGE_S3_ACCESS_KEY_ID",
    "STORAGE_S3_SECRET_ACCESS_KEY",
  ];
  if (
    !allOrNone(env, storage, "Attachment storage", errors) &&
    !errors.some((e) => e.startsWith("Attachment"))
  ) {
    warnings.push(
      "Attachment storage (STORAGE_S3_*) isn't set: file sharing in group chats stays off.",
    );
  }
  const recording = [
    "RECORDING_S3_ENDPOINT",
    "RECORDING_S3_BUCKET",
    "RECORDING_S3_ACCESS_KEY_ID",
    "RECORDING_S3_SECRET_ACCESS_KEY",
  ];
  if (
    !allOrNone(env, recording, "Recording storage", errors) &&
    !errors.some((e) => e.startsWith("Recording"))
  ) {
    warnings.push(
      "Recording storage (RECORDING_S3_*) isn't set: Premium class recording stays off.",
    );
  }
  if (!set(env, "NEXT_PUBLIC_SENTRY_DSN")) {
    warnings.push(
      "NEXT_PUBLIC_SENTRY_DSN isn't set: errors aren't reported anywhere but the logs.",
    );
  }
  if (env.EXPO_PUSH_ENABLED !== "true") {
    warnings.push("EXPO_PUSH_ENABLED isn't true: the mobile apps get no push notifications.");
  }
  if (!set(env, "APPLE_TEAM_ID")) {
    warnings.push("APPLE_TEAM_ID isn't set: iOS universal links won't open the app.");
  }
  return { errors, warnings };
}
