import { describe, expect, it } from "vitest";
import { checkProductionConfig, type EnvRecord } from "./config-check";

const secret = "x".repeat(40);
const complete: EnvRecord = {
  NEXT_PUBLIC_APP_URL: "https://yoga.example.com",
  DATABASE_URL: "postgresql://app:pw@ep-x-pooler.ap-south-1.aws.neon.tech/neondb?sslmode=require",
  BETTER_AUTH_SECRET: secret,
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Yoga <hello@example.com>",
  CRON_SECRET: secret,
  LIVEKIT_URL: "wss://yoga.livekit.cloud",
  LIVEKIT_API_KEY: "key",
  LIVEKIT_API_SECRET: secret,
  RAZORPAY_KEY_ID: "rzp_live_abc",
  RAZORPAY_KEY_SECRET: secret,
  RAZORPAY_WEBHOOK_SECRET: secret,
  STORAGE_S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
  STORAGE_S3_BUCKET: "attachments",
  STORAGE_S3_ACCESS_KEY_ID: "id",
  STORAGE_S3_SECRET_ACCESS_KEY: "secret",
  RECORDING_S3_ENDPOINT: "https://acc.r2.cloudflarestorage.com",
  RECORDING_S3_BUCKET: "recordings",
  RECORDING_S3_ACCESS_KEY_ID: "id",
  RECORDING_S3_SECRET_ACCESS_KEY: "secret",
  NEXT_PUBLIC_SENTRY_DSN: "https://k@o1.ingest.sentry.io/2",
  EXPO_PUSH_ENABLED: "true",
  APPLE_TEAM_ID: "ABCDE12345",
};

describe("checkProductionConfig", () => {
  it("passes a complete production configuration", () => {
    expect(checkProductionConfig(complete)).toEqual({ errors: [], warnings: [] });
  });

  it("refuses a local or plain-http app URL, PGlite and missing secrets", () => {
    const { errors } = checkProductionConfig({
      ...complete,
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      DATABASE_URL: "pglite:./.data/dev-db",
      BETTER_AUTH_SECRET: "short",
      CRON_SECRET: undefined,
      RESEND_API_KEY: "",
    });
    expect(errors).toHaveLength(5);
    expect(errors.join("\n")).toMatch(/NEXT_PUBLIC_APP_URL/);
    expect(errors.join("\n")).toMatch(/subscriptions never expire/);
  });

  it("requires live Razorpay keys and complete LiveKit settings", () => {
    const { errors } = checkProductionConfig({
      ...complete,
      RAZORPAY_KEY_ID: "rzp_test_abc",
      LIVEKIT_API_SECRET: undefined,
    });
    expect(errors).toEqual([
      "LiveKit: set all of LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET (missing LIVEKIT_API_SECRET).",
      "RAZORPAY_KEY_ID must be a live-mode key (rzp_live_…) in production; test keys take no real payments.",
    ]);
  });

  it("warns about optional features that would stay off, without failing", () => {
    const report = checkProductionConfig({
      ...complete,
      STORAGE_S3_ENDPOINT: undefined,
      STORAGE_S3_BUCKET: undefined,
      STORAGE_S3_ACCESS_KEY_ID: undefined,
      STORAGE_S3_SECRET_ACCESS_KEY: undefined,
      NEXT_PUBLIC_SENTRY_DSN: undefined,
      EXPO_PUSH_ENABLED: undefined,
    });
    expect(report.errors).toEqual([]);
    expect(report.warnings).toHaveLength(3);
  });

  it("allows no Razorpay at all (admins grant memberships, D-57) but not half a setup", () => {
    const none = checkProductionConfig({
      ...complete,
      RAZORPAY_KEY_ID: undefined,
      RAZORPAY_KEY_SECRET: undefined,
      RAZORPAY_WEBHOOK_SECRET: undefined,
    });
    expect(none.errors).toEqual([]);
    expect(none.warnings.join("\n")).toMatch(/Razorpay isn't set/);
    const partial = checkProductionConfig({ ...complete, RAZORPAY_WEBHOOK_SECRET: undefined });
    expect(partial.errors).toEqual([
      "Razorpay: set all of RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET (missing RAZORPAY_WEBHOOK_SECRET).",
    ]);
  });

  it("never echoes a value", () => {
    const report = checkProductionConfig({ ...complete, RAZORPAY_KEY_ID: "rzp_test_SECRETVALUE" });
    expect(JSON.stringify(report)).not.toContain("SECRETVALUE");
  });
});
