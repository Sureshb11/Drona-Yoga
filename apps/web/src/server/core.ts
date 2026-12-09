import "server-only";
import {
  createConsoleEmailProvider,
  createCore,
  createLiveKitGateway,
  createExpoPushProvider,
  createRazorpayGateway,
  createLocalStorageProvider,
  createS3StorageProvider,
  createResendEmailProvider,
  type Core,
  type EmailProvider,
  type LiveKitConfig,
  type LiveKitGateway,
  type RazorpayConfig,
  type RazorpayGateway,
  type StorageProvider,
} from "@repo/core";
import { createDatabase, type DatabaseHandle } from "@repo/db";
import { clientEnv } from "@/env/client";
import { serverEnv } from "@/env/server";
import { brand } from "@/lib/brand";
import { checkProductionConfig } from "./config-check";

const DEV_DATABASE_URL = "pglite:./.data/dev-db";
const DEV_UPLOADS_DIR = "./.data/uploads";

interface CoreState {
  core: Core;
  handle: DatabaseHandle;
}

// One instance per server process (kept on globalThis so dev hot reloads don't open more).
const globalForCore = globalThis as typeof globalThis & { __coreState?: CoreState };

class ConfigurationError extends Error {
  override name = "ConfigurationError";
}

function isDevelopment() {
  return serverEnv.APP_ENV === "development" && serverEnv.NODE_ENV !== "production";
}

function emailProvider(): EmailProvider {
  if (serverEnv.RESEND_API_KEY && serverEnv.EMAIL_FROM) {
    return createResendEmailProvider({
      apiKey: serverEnv.RESEND_API_KEY,
      from: serverEnv.EMAIL_FROM,
    });
  }
  if (isDevelopment()) return createConsoleEmailProvider();
  throw new ConfigurationError(
    "Set RESEND_API_KEY and EMAIL_FROM to send email outside development.",
  );
}

/**
 * Attachment storage: the private R2 bucket when the STORAGE_S3_ values are set; otherwise local
 * disk in development (git-ignored). Elsewhere file sharing stays off (uploads return
 * SERVICE_UNAVAILABLE) until the bucket is configured (D-37).
 */
function storageProvider(): StorageProvider | undefined {
  const {
    STORAGE_S3_ENDPOINT: endpoint,
    STORAGE_S3_BUCKET: bucket,
    STORAGE_S3_ACCESS_KEY_ID: accessKeyId,
    STORAGE_S3_SECRET_ACCESS_KEY: secretAccessKey,
  } = serverEnv;
  if (endpoint || bucket || accessKeyId || secretAccessKey) {
    if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) {
      throw new ConfigurationError(
        "Set all of STORAGE_S3_ENDPOINT, STORAGE_S3_BUCKET, STORAGE_S3_ACCESS_KEY_ID and STORAGE_S3_SECRET_ACCESS_KEY.",
      );
    }
    return createS3StorageProvider({
      endpoint,
      bucket,
      region: serverEnv.STORAGE_S3_REGION,
      accessKeyId,
      secretAccessKey,
    });
  }
  if (!isDevelopment()) return undefined;
  return createLocalStorageProvider(serverEnv.LOCAL_UPLOADS_DIR ?? DEV_UPLOADS_DIR);
}

/**
 * LiveKit Cloud for live classes, when all three LIVEKIT_ values are set (otherwise classes
 * answer SERVICE_UNAVAILABLE). Recording needs the RECORDING_S3_ bucket too.
 */
function liveKit(): { config: LiveKitConfig; gateway: LiveKitGateway } | null {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = serverEnv;
  if (!LIVEKIT_URL && !LIVEKIT_API_KEY && !LIVEKIT_API_SECRET) return null;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    throw new ConfigurationError("Set all of LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET.");
  }
  const s3 = serverEnv;
  const recording =
    s3.RECORDING_S3_ENDPOINT &&
    s3.RECORDING_S3_BUCKET &&
    s3.RECORDING_S3_ACCESS_KEY_ID &&
    s3.RECORDING_S3_SECRET_ACCESS_KEY
      ? {
          endpoint: s3.RECORDING_S3_ENDPOINT,
          bucket: s3.RECORDING_S3_BUCKET,
          region: s3.RECORDING_S3_REGION,
          accessKeyId: s3.RECORDING_S3_ACCESS_KEY_ID,
          secretAccessKey: s3.RECORDING_S3_SECRET_ACCESS_KEY,
        }
      : null;
  const config: LiveKitConfig = {
    url: LIVEKIT_URL,
    apiKey: LIVEKIT_API_KEY,
    apiSecret: LIVEKIT_API_SECRET,
    recording,
  };
  return { config, gateway: createLiveKitGateway(config) };
}

/**
 * Razorpay for checkout and payment webhooks, when all three RAZORPAY_ values are set (otherwise
 * payments answer SERVICE_UNAVAILABLE). Live keys are refused outside APP_ENV=production, so
 * development, preview and staging can only ever use Razorpay Test Mode.
 */
function razorpay(): { config: RazorpayConfig; gateway: RazorpayGateway } | null {
  const { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET } = serverEnv;
  if (!RAZORPAY_KEY_ID && !RAZORPAY_KEY_SECRET && !RAZORPAY_WEBHOOK_SECRET) return null;
  if (!RAZORPAY_KEY_ID || !RAZORPAY_KEY_SECRET || !RAZORPAY_WEBHOOK_SECRET) {
    throw new ConfigurationError(
      "Set all of RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET and RAZORPAY_WEBHOOK_SECRET.",
    );
  }
  if (RAZORPAY_KEY_ID.startsWith("rzp_live_") && serverEnv.APP_ENV !== "production") {
    throw new ConfigurationError("Use Razorpay test-mode keys (rzp_test_…) outside production.");
  }
  const config: RazorpayConfig = {
    keyId: RAZORPAY_KEY_ID,
    keySecret: RAZORPAY_KEY_SECRET,
    webhookSecret: RAZORPAY_WEBHOOK_SECRET,
  };
  return { config, gateway: createRazorpayGateway(config) };
}

/**
 * Production refuses to start half-configured (docs/DEPLOYMENT.md lists every variable); optional
 * features that would stay off are logged once.
 */
function assertProductionConfig() {
  if (serverEnv.APP_ENV !== "production") return;
  const { errors, warnings } = checkProductionConfig({
    ...process.env,
    NEXT_PUBLIC_APP_URL: clientEnv.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SENTRY_DSN: clientEnv.NEXT_PUBLIC_SENTRY_DSN,
  });
  for (const warning of warnings) console.warn(`[config] ${warning}`);
  if (errors.length) throw new ConfigurationError(errors.join(" "));
}

function build(): CoreState {
  assertProductionConfig();
  const url = serverEnv.DATABASE_URL ?? (isDevelopment() ? DEV_DATABASE_URL : undefined);
  if (!url) throw new ConfigurationError("Set DATABASE_URL.");
  if (url.startsWith("pglite:") && serverEnv.APP_ENV === "production") {
    throw new ConfigurationError("PGlite is for local development only.");
  }
  if (!serverEnv.BETTER_AUTH_SECRET) {
    throw new ConfigurationError("Set BETTER_AUTH_SECRET (at least 32 random characters).");
  }
  const handle = createDatabase(url);
  const origin = clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "");
  const core = createCore({
    db: handle.db,
    email: emailProvider(),
    storage: storageProvider(),
    livekit: liveKit(),
    razorpay: razorpay(),
    push: serverEnv.EXPO_PUSH_ENABLED
      ? createExpoPushProvider({ accessToken: serverEnv.EXPO_ACCESS_TOKEN })
      : null,
    secret: serverEnv.BETTER_AUTH_SECRET,
    baseUrl: origin,
    appName: brand.name,
    trustedOrigins: trustedOrigins().filter((o) => o !== origin),
    links: {
      verifyEmail: (token) => `${origin}/verify-email?token=${encodeURIComponent(token)}`,
      resetPassword: (token) => `${origin}/reset-password?token=${encodeURIComponent(token)}`,
    },
  });
  return { core, handle };
}

/** Origins allowed to make cookie-authenticated requests: the app itself plus configured extras. */
export function trustedOrigins(): string[] {
  const extras = (serverEnv.AUTH_TRUSTED_ORIGINS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return [clientEnv.NEXT_PUBLIC_APP_URL.replace(/\/+$/, ""), ...extras];
}

/** The wired services (lazy, so builds and static pages never need database credentials). */
export function getCore(): Core {
  globalForCore.__coreState ??= build();
  return globalForCore.__coreState.core;
}

/** Test hook: the underlying database handle. */
export function getDatabaseHandle(): DatabaseHandle {
  getCore();
  return globalForCore.__coreState!.handle;
}
