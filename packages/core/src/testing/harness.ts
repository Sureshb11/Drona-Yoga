import type { UserRole } from "@repo/contracts";
import { createTestDatabase, users, type DatabaseHandle } from "@repo/db";
import { eq } from "drizzle-orm";
import { createCore, type Core } from "../container";
import { createMemoryEmailProvider, type EmailMessage } from "../email/provider";
import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "../seed/development";
import { createMemoryStorageProvider } from "../storage/provider";
import type { RequestMeta } from "../auth/context";
import type { LiveKitConfig, LiveKitGateway } from "../classroom/livekit";
import type { BillingRules } from "../billing/pricing";
import type { RazorpayConfig, RazorpayGateway } from "../billing/razorpay";
import type { PushProvider } from "../notifications/push";

export const TEST_PASSWORD = "correct horse battery staple";

export interface TestCore extends Core {
  handle: DatabaseHandle;
  outbox: EmailMessage[];
  files: Map<string, Uint8Array>;
}

/** A fully wired core on a fresh in-memory database with a capturing email provider. */
export async function createTestCore(
  options: {
    longPollMs?: number;
    livekit?: { config: LiveKitConfig; gateway: LiveKitGateway } | null;
    razorpay?: { config: RazorpayConfig; gateway: RazorpayGateway } | null;
    billingRules?: Partial<BillingRules>;
    push?: PushProvider | null;
    now?: () => Date;
  } = {},
): Promise<TestCore> {
  const handle = await createTestDatabase();
  const email = createMemoryEmailProvider();
  const storage = createMemoryStorageProvider();
  const core = createCore({
    db: handle.db,
    email,
    storage,
    longPollMs: options.longPollMs ?? 1_500,
    livekit: options.livekit,
    razorpay: options.razorpay,
    billingRules: options.billingRules,
    push: options.push,
    now: options.now,
    secret: "test-secret-that-is-at-least-32-characters-long",
    baseUrl: "http://localhost:3000",
    appName: "Test Yoga",
    links: {
      verifyEmail: (token) => `http://localhost:3000/verify-email?token=${token}`,
      resetPassword: (token) => `http://localhost:3000/reset-password?token=${token}`,
    },
  });
  return { ...core, handle, outbox: email.outbox, files: storage.files };
}

let ipCounter = 0;
/** Fresh request metadata; a distinct IP per call keeps rate-limit buckets independent. */
export function meta(
  ipAddress = `10.0.${Math.floor(++ipCounter / 250)}.${ipCounter % 250}`,
): RequestMeta {
  return { requestId: `req-${ipCounter}`, ipAddress, userAgent: "vitest" };
}

export function tokenFromLatestEmail(core: TestCore, to: string, tag: EmailMessage["tag"]): string {
  const message = [...core.outbox].reverse().find((m) => m.to === to && m.tag === tag);
  if (!message) throw new Error(`No ${tag} email for ${to}`);
  const match = /token=([^\s&"]+)/.exec(message.text);
  if (!match?.[1]) throw new Error("No token in email");
  return decodeURIComponent(match[1]);
}

/** Turns Set-Cookie headers into a request Cookie header. */
export function cookieHeader(setCookies: string[]): Headers {
  const cookie = setCookies.map((c) => c.split(";")[0]).join("; ");
  return new Headers({ cookie });
}

/** Signs up, verifies and (optionally) promotes a user; returns a signed-in cookie header. */
export async function createSignedInUser(
  core: TestCore,
  email: string,
  role: UserRole = "student",
) {
  await core.authService.signUp(
    { name: email.split("@")[0]!, email, password: TEST_PASSWORD },
    meta(),
  );
  await core.authService.verifyEmail(tokenFromLatestEmail(core, email, "verify-email"), meta());
  if (role !== "student") await core.db.update(users).set({ role }).where(eq(users.email, email));
  const signIn = await core.authService.signIn({ email, password: TEST_PASSWORD }, meta(), {
    includeToken: false,
  });
  const headers = cookieHeader(signIn.setCookies);
  const actor = await core.authService.resolveActor(headers);
  if (!actor) throw new Error("Expected a signed-in actor");
  return { headers, actor, userId: signIn.body.user.id };
}

/** A test core with the development seed (1 admin, 2 instructors, 6 students, 2 batches). */
export async function createSeededTestCore(options: Parameters<typeof createTestCore>[0] = {}) {
  const core = await createTestCore(options);
  await seedDevelopmentData(core.db);
  const sessions = new Map<string, Awaited<ReturnType<typeof signInSeeded>>>();
  async function signInSeeded(local: string) {
    const signIn = await core.authService.signIn(
      { email: seedEmail(local), password: SEED_PASSWORD },
      meta(),
      { includeToken: false },
    );
    const headers = cookieHeader(signIn.setCookies);
    const actor = await core.authService.resolveActor(headers);
    if (!actor) throw new Error(`Could not sign in ${local}`);
    return actor;
  }
  /** The signed-in actor for a seeded account ("admin", "meera.iyer", "ananya.rao", …). */
  async function as(local: string) {
    let actor = sessions.get(local);
    if (!actor) {
      actor = await signInSeeded(local);
      sessions.set(local, actor);
    }
    return actor;
  }
  /** Re-reads an account's permissions and status (after role or grant changes). */
  async function refresh(local: string) {
    sessions.delete(local);
    return as(local);
  }
  return { core, as, refresh };
}
