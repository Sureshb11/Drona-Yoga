import "server-only";
import { booleanEnvSchema, createEnv } from "@repo/validation";
import { z } from "zod";

/**
 * Server-only environment variables. Importing this module from a Client Component fails
 * the build (`server-only`), so secrets cannot leak into browser bundles.
 *
 * Secrets are optional here so `next build` works without them; `getCore()` checks that the
 * ones it needs are present (and that production never falls back to development defaults).
 */
export const serverEnv = createEnv({
  clientPrefix: "NEXT_PUBLIC_",
  isServer: true,
  server: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_ENV: z.enum(["development", "preview", "staging", "production"]).default("development"),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    /** Build/release identifier reported by /api/v1/health (e.g. a git SHA set by CI). */
    APP_VERSION: z.string().trim().max(64).default("dev"),
    /**
     * Role-area pages that still render development data. Defaults to on outside production
     * and off in production; the pages also require a signed-in user with the right role.
     */
    UI_PREVIEW: booleanEnvSchema.optional(),
    /**
     * Neon pooled connection string (postgres://…), or `pglite:<dir>` for credential-free local
     * development. Required outside development.
     */
    DATABASE_URL: z
      .string()
      .trim()
      .regex(
        /^(postgres(ql)?:\/\/|pglite:)/,
        "Must start with postgres://, postgresql:// or pglite:",
      )
      .optional(),
    /** Signs session cookies and bearer tokens. At least 32 random characters. */
    BETTER_AUTH_SECRET: z.string().min(32, "Use at least 32 random characters").optional(),
    /** Resend API key for transactional email. Without it, development prints emails to the console. */
    RESEND_API_KEY: z.string().trim().min(1).optional(),
    /** Verified sender, e.g. "Drona Yoga <hello@example.com>". */
    EMAIL_FROM: z.string().trim().min(3).optional(),
    /** Extra origins allowed to call the API with cookies (comma-separated), e.g. a preview URL. */
    AUTH_TRUSTED_ORIGINS: z.string().trim().optional(),
    /** Development only: where attachments are stored on disk. Defaults to ./.data/uploads. */
    LOCAL_UPLOADS_DIR: z.string().trim().min(1).optional(),
    /** Bearer secret for scheduled jobs (/api/v1/internal/cron/*). Without it those routes are off. */
    CRON_SECRET: z.string().min(32, "Use at least 32 random characters").optional(),
    /** LiveKit Cloud project URL (wss://…). Live classes answer 503 without the three LIVEKIT_ values. */
    LIVEKIT_URL: z
      .string()
      .trim()
      .regex(/^wss?:\/\/[^\s/]+/, "Use the wss:// project URL")
      .optional(),
    LIVEKIT_API_KEY: z.string().trim().min(1).optional(),
    /** Signs join tokens and verifies webhooks. */
    LIVEKIT_API_SECRET: z.string().trim().min(16).optional(),
    /**
     * Private S3-compatible bucket (Cloudflare R2) for chat attachments. File sharing is off outside
     * development without all four STORAGE_S3_ values (plus the region, "auto" for R2).
     */
    STORAGE_S3_ENDPOINT: z.url({ protocol: /^https$/ }).optional(),
    STORAGE_S3_BUCKET: z.string().trim().min(3).optional(),
    STORAGE_S3_REGION: z.string().trim().min(1).default("auto"),
    STORAGE_S3_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    STORAGE_S3_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
    /** Private S3-compatible bucket (R2) for Premium class recordings; recording is off without it. */
    RECORDING_S3_ENDPOINT: z.url({ protocol: /^https$/ }).optional(),
    RECORDING_S3_BUCKET: z.string().trim().min(3).optional(),
    RECORDING_S3_REGION: z.string().trim().min(1).default("auto"),
    RECORDING_S3_ACCESS_KEY_ID: z.string().trim().min(1).optional(),
    RECORDING_S3_SECRET_ACCESS_KEY: z.string().trim().min(1).optional(),
    /**
     * Razorpay API key id (rzp_test_… or rzp_live_…). Public by design: Checkout needs it.
     * Outside APP_ENV=production only test-mode keys are accepted. Payments answer 503 without
     * all three RAZORPAY_ values.
     */
    RAZORPAY_KEY_ID: z
      .string()
      .trim()
      .regex(/^rzp_(test|live)_[A-Za-z0-9]+$/, "Use the key id from the Razorpay dashboard")
      .optional(),
    /** Signs Checkout results and authenticates server-to-server API calls. Never sent to clients. */
    RAZORPAY_KEY_SECRET: z.string().trim().min(16).optional(),
    /** The secret set on the webhook in the Razorpay dashboard (different from the key secret). */
    RAZORPAY_WEBHOOK_SECRET: z.string().trim().min(16).optional(),
    /**
     * Send push notifications through the Expo push service. Off by default, so development and
     * tests never contact Expo; notifications still reach the in-app inbox.
     */
    EXPO_PUSH_ENABLED: booleanEnvSchema.optional(),
    /** Only when "enhanced push security" is on for the Expo project. A server secret. */
    EXPO_ACCESS_TOKEN: z.string().trim().min(20).optional(),
    /**
     * Universal links (iOS) and App Links (Android): the web app serves
     * /.well-known/apple-app-site-association and /.well-known/assetlinks.json from these.
     */
    APPLE_TEAM_ID: z
      .string()
      .trim()
      .regex(/^[A-Z0-9]{10}$/, "The 10-character Apple Developer team id")
      .optional(),
    MOBILE_IOS_BUNDLE_ID: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/, "A bundle identifier such as com.example.app")
      .optional(),
    MOBILE_ANDROID_PACKAGE: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, "A package name such as com.example.app")
      .optional(),
    /** Comma-separated SHA-256 signing-certificate fingerprints (AA:BB:…), from Play Console. */
    MOBILE_ANDROID_CERT_SHA256: z
      .string()
      .trim()
      .regex(
        /^([0-9A-F]{2}(:[0-9A-F]{2}){31})(,\s*[0-9A-F]{2}(:[0-9A-F]{2}){31})*$/,
        "Comma-separated SHA-256 fingerprints",
      )
      .optional(),
  },
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
    APP_ENV: process.env.APP_ENV,
    LOG_LEVEL: process.env.LOG_LEVEL,
    APP_VERSION: process.env.APP_VERSION ?? process.env.VERCEL_GIT_COMMIT_SHA,
    UI_PREVIEW: process.env.UI_PREVIEW,
    DATABASE_URL: process.env.DATABASE_URL,
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    RESEND_API_KEY: process.env.RESEND_API_KEY,
    EMAIL_FROM: process.env.EMAIL_FROM,
    AUTH_TRUSTED_ORIGINS: process.env.AUTH_TRUSTED_ORIGINS,
    LOCAL_UPLOADS_DIR: process.env.LOCAL_UPLOADS_DIR,
    CRON_SECRET: process.env.CRON_SECRET,
    LIVEKIT_URL: process.env.LIVEKIT_URL,
    LIVEKIT_API_KEY: process.env.LIVEKIT_API_KEY,
    LIVEKIT_API_SECRET: process.env.LIVEKIT_API_SECRET,
    STORAGE_S3_ENDPOINT: process.env.STORAGE_S3_ENDPOINT,
    STORAGE_S3_BUCKET: process.env.STORAGE_S3_BUCKET,
    STORAGE_S3_REGION: process.env.STORAGE_S3_REGION,
    STORAGE_S3_ACCESS_KEY_ID: process.env.STORAGE_S3_ACCESS_KEY_ID,
    STORAGE_S3_SECRET_ACCESS_KEY: process.env.STORAGE_S3_SECRET_ACCESS_KEY,
    RECORDING_S3_ENDPOINT: process.env.RECORDING_S3_ENDPOINT,
    RECORDING_S3_BUCKET: process.env.RECORDING_S3_BUCKET,
    RECORDING_S3_REGION: process.env.RECORDING_S3_REGION,
    RECORDING_S3_ACCESS_KEY_ID: process.env.RECORDING_S3_ACCESS_KEY_ID,
    RECORDING_S3_SECRET_ACCESS_KEY: process.env.RECORDING_S3_SECRET_ACCESS_KEY,
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
    EXPO_PUSH_ENABLED: process.env.EXPO_PUSH_ENABLED,
    EXPO_ACCESS_TOKEN: process.env.EXPO_ACCESS_TOKEN,
    APPLE_TEAM_ID: process.env.APPLE_TEAM_ID,
    MOBILE_IOS_BUNDLE_ID: process.env.MOBILE_IOS_BUNDLE_ID,
    MOBILE_ANDROID_PACKAGE: process.env.MOBILE_ANDROID_PACKAGE,
    MOBILE_ANDROID_CERT_SHA256: process.env.MOBILE_ANDROID_CERT_SHA256,
  },
});
