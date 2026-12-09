import {
  accounts,
  profiles,
  sessions,
  students,
  users,
  verifications,
  type Database,
} from "@repo/db";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@repo/validation";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { bearer } from "better-auth/plugins/bearer";
import { eq } from "drizzle-orm";
import type { EmailProvider } from "../email/provider";
import { resetPasswordMessage, verifyEmailMessage } from "../email/templates";

export interface AuthConfig {
  db: Database;
  email: EmailProvider;
  /** At least 32 random characters (BETTER_AUTH_SECRET). Signs session cookies and bearer tokens. */
  secret: string;
  /** Public origin of the web app, e.g. https://app.example.com. */
  baseUrl: string;
  appName: string;
  /** Pages that receive the one-time tokens from emails. */
  links: {
    verifyEmail: (token: string) => string;
    resetPassword: (token: string) => string;
  };
  /** Extra origins allowed to call the auth API (e.g. the Expo dev server). */
  trustedOrigins?: string[];
}

export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
export const VERIFY_EMAIL_TTL_SECONDS = 60 * 60 * 24;
export const RESET_PASSWORD_TTL_SECONDS = 60 * 60;

/**
 * Better Auth configured for this platform. The app never mounts its HTTP handler; the
 * /api/v1/auth routes call `auth.api.*` through AuthService so every response uses the shared
 * contracts and error envelope.
 */
export function createBetterAuth(config: AuthConfig) {
  if (config.secret.length < 32) throw new Error("The auth secret must be at least 32 characters.");

  return betterAuth({
    appName: config.appName,
    baseURL: config.baseUrl,
    basePath: "/api/v1/auth",
    secret: config.secret,
    trustedOrigins: [config.baseUrl, ...(config.trustedOrigins ?? [])],
    telemetry: { enabled: false },
    // Rate limiting is applied by AuthService (Postgres-backed), since the handler isn't mounted.
    rateLimit: { enabled: false },
    database: drizzleAdapter(config.db, {
      provider: "pg",
      usePlural: true,
      transaction: true,
      schema: { users, sessions, accounts, verifications },
    }),
    advanced: {
      database: { generateId: "uuid" },
      cookiePrefix: "drona",
      useSecureCookies: config.baseUrl.startsWith("https://"),
      defaultCookieAttributes: { sameSite: "lax", httpOnly: true },
    },
    user: {
      additionalFields: {
        // Server-controlled: sign-up input can never set these.
        role: { type: "string", required: false, input: false, defaultValue: "student" },
        status: { type: "string", required: false, input: false, defaultValue: "active" },
      },
    },
    session: {
      expiresIn: SESSION_TTL_SECONDS,
      updateAge: 60 * 60 * 24,
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: false,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: RESET_PASSWORD_TTL_SECONDS,
      sendResetPassword: async ({ user, token }) => {
        await config.email.send(
          resetPasswordMessage({
            appName: config.appName,
            to: user.email,
            name: user.name,
            url: config.links.resetPassword(token),
          }),
        );
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: false,
      autoSignInAfterVerification: false,
      expiresIn: VERIFY_EMAIL_TTL_SECONDS,
      sendVerificationEmail: async ({ user, token }) => {
        await config.email.send(
          verifyEmailMessage({
            appName: config.appName,
            to: user.email,
            name: user.name,
            url: config.links.verifyEmail(token),
          }),
        );
      },
    },
    databaseHooks: {
      user: {
        create: {
          // Every account gets its profile and role record. Idempotent, so a retry can't fail.
          after: async (user) => {
            await config.db.insert(profiles).values({ userId: user.id }).onConflictDoNothing();
            const role = (user as { role?: string }).role ?? "student";
            if (role === "student") {
              await config.db.insert(students).values({ userId: user.id }).onConflictDoNothing();
            }
          },
        },
      },
      session: {
        create: {
          // Suspended accounts can't start new sessions on any device.
          before: async (session) => {
            const [owner] = await config.db
              .select({ status: users.status })
              .from(users)
              .where(eq(users.id, session.userId));
            if (!owner || owner.status === "suspended") {
              throw new APIError("FORBIDDEN", {
                code: "ACCOUNT_SUSPENDED",
                message: "This account is suspended.",
              });
            }
          },
        },
      },
    },
    plugins: [bearer({ requireSignature: true })],
  });
}

export type BetterAuthInstance = ReturnType<typeof createBetterAuth>;
