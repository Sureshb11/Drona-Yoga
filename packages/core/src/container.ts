import type { Database } from "@repo/db";
import { createBetterAuth, type AuthConfig } from "./auth/better-auth";
import { createBillingAdminService } from "./billing/admin";
import type { BillingRules } from "./billing/pricing";
import type { RazorpayConfig, RazorpayGateway } from "./billing/razorpay";
import { createBillingService } from "./billing/service";
import type { LiveKitConfig, LiveKitGateway } from "./classroom/livekit";
import { createClassroomService } from "./classroom/service";
import { createAuthService } from "./auth/service";
import { createAuditLogService } from "./services/audit-logs";
import { createBatchService } from "./services/batches";
import { createGroupService } from "./services/groups";
import type { StorageProvider } from "./storage/provider";
import { createMeService } from "./services/me";
import type { PushProvider } from "./notifications/push";
import { createNotificationService } from "./notifications/service";
import { createUserAdminService } from "./services/users";

/** Wires every service to one database and auth configuration. Apps create this once. */
export interface CoreConfig extends AuthConfig {
  db: Database;
  /** Private file storage for attachments; uploads answer SERVICE_UNAVAILABLE without it. */
  storage?: StorageProvider;
  /** Long-poll budget for the group updates feed (tests shorten it). */
  longPollMs?: number;
  /** LiveKit Cloud for live classes; the classroom answers SERVICE_UNAVAILABLE without it. */
  livekit?: { config: LiveKitConfig; gateway: LiveKitGateway } | null;
  /** Razorpay for checkout and payment webhooks; payments answer SERVICE_UNAVAILABLE without it. */
  razorpay?: { config: RazorpayConfig; gateway: RazorpayGateway } | null;
  /** Push delivery (Expo push service); notifications stay in the in-app inbox without it. */
  push?: PushProvider | null;
  /** Billing rule overrides (tests); defaults in billing/pricing.ts. */
  billingRules?: Partial<BillingRules>;
  /** Clock override for tests. */
  now?: () => Date;
}

export function createCore(config: CoreConfig) {
  const auth = createBetterAuth(config);
  const billing = createBillingService({
    db: config.db,
    razorpay: config.razorpay,
    appName: config.appName,
    rules: config.billingRules,
    now: config.now,
  });
  return {
    db: config.db,
    auth,
    authService: createAuthService({ db: config.db, auth }),
    me: createMeService({ db: config.db }),
    users: createUserAdminService({
      db: config.db,
      email: config.email,
      appName: config.appName,
      links: config.links,
      now: config.now,
    }),
    auditLogs: createAuditLogService({ db: config.db }),
    batches: createBatchService({ db: config.db, now: config.now }),
    classroom: createClassroomService({ db: config.db, livekit: config.livekit, now: config.now }),
    billing,
    billingAdmin: createBillingAdminService({ db: config.db, billing, now: config.now }),
    notifications: createNotificationService({ db: config.db, push: config.push, now: config.now }),
    groups: createGroupService({
      db: config.db,
      storage: config.storage,
      longPollMs: config.longPollMs,
    }),
  };
}

export type Core = ReturnType<typeof createCore>;
