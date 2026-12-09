import type {
  SessionResponse,
  SignInRequest,
  SignUpRequest,
  UserRole,
  UserStatus,
} from "@repo/contracts";
import { sessions, users, type Database } from "@repo/db";
import { APIError } from "better-auth/api";
import { eq, sql } from "drizzle-orm";
import { AppError } from "../errors";
import { consumeRateLimit, RATE_LIMITS } from "../services/rate-limit";
import type { BetterAuthInstance } from "./better-auth";
import type { Actor, RequestMeta } from "./context";
import { loadRolePermissions } from "./permissions";

const NEUTRAL = {
  signUp:
    "Thanks! If this email can be used, we've sent a link to confirm it. Check your inbox to finish creating your account.",
  resend: "If an account with this email needs confirming, we've sent a new link.",
  forgot: "If an account exists for this email, we've sent a link to reset the password.",
} as const;

const INVALID_LINK = "This link is invalid or has expired. Request a new one.";

/** Maps Better Auth errors to stable contract error codes with user-safe messages. */
function toAppError(error: unknown): AppError | null {
  if (!(error instanceof APIError)) return null;
  const code = (error.body as { code?: string } | undefined)?.code;
  switch (code) {
    case "INVALID_EMAIL_OR_PASSWORD":
      return new AppError("UNAUTHENTICATED", "Email or password is incorrect.");
    case "EMAIL_NOT_VERIFIED":
      return new AppError(
        "EMAIL_NOT_VERIFIED",
        "Please confirm your email address first. You can request a new confirmation link.",
      );
    case "ACCOUNT_SUSPENDED":
      return new AppError("FORBIDDEN", "This account is suspended. Contact support for help.");
    case "INVALID_TOKEN":
    case "TOKEN_EXPIRED":
      return new AppError("VALIDATION_FAILED", INVALID_LINK);
    case "PASSWORD_TOO_SHORT":
    case "PASSWORD_TOO_LONG":
      return new AppError("VALIDATION_FAILED", "Choose a password between 10 and 128 characters.", {
        details: { password: ["Choose a password between 10 and 128 characters."] },
      });
    default:
      return null;
  }
}

function headersFrom(meta: RequestMeta, base?: Headers): Headers {
  const headers = new Headers(base);
  if (meta.ipAddress) headers.set("x-forwarded-for", meta.ipAddress);
  if (meta.userAgent) headers.set("user-agent", meta.userAgent);
  return headers;
}

const ipKey = (bucket: string, meta: RequestMeta) => `${bucket}:ip:${meta.ipAddress ?? "unknown"}`;

export interface SignInResult {
  body: SessionResponse & { token?: string };
  /** Set-Cookie headers to forward (web session cookie). */
  setCookies: string[];
}

/**
 * Authentication use cases. Wraps Better Auth so that:
 * - inputs are already validated against the shared contracts,
 * - sensitive endpoints are rate limited per IP and per email,
 * - responses never reveal whether an email has an account (sign-up, resend, forgot),
 * - errors become contract error codes.
 */
export function createAuthService(deps: { db: Database; auth: BetterAuthInstance }) {
  const { db, auth } = deps;

  async function buildSession(userId: string, expiresAt: Date): Promise<SessionResponse> {
    const [user] = await db.select().from(users).where(eq(users.id, userId));
    if (!user) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role as UserRole,
        status: user.status,
      },
      permissions: await loadRolePermissions(db, user.role),
      expiresAt: expiresAt.toISOString(),
    };
  }

  return {
    /** Resolves the caller from the session cookie or `Authorization: Bearer`. Null if signed out. */
    async resolveActor(headers: Headers): Promise<Actor | null> {
      const result = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
      if (!result) return null;
      // Role and status are re-read from the database, never taken from the session payload.
      const [user] = await db.select().from(users).where(eq(users.id, result.user.id));
      if (!user) return null;
      return {
        userId: user.id,
        sessionId: result.session.id,
        email: user.email,
        name: user.name,
        role: user.role as UserRole,
        status: user.status as UserStatus,
        emailVerified: user.emailVerified,
        permissions: new Set(await loadRolePermissions(db, user.role)),
      };
    },

    async session(actor: Actor, headers: Headers): Promise<SessionResponse> {
      const result = await auth.api.getSession({ headers, query: { disableCookieCache: true } });
      if (!result) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
      return buildSession(actor.userId, new Date(result.session.expiresAt));
    },

    async signUp(input: Omit<SignUpRequest, "acceptTerms">, meta: RequestMeta) {
      await consumeRateLimit(db, ipKey("sign-up", meta), RATE_LIMITS.signUp);
      try {
        await auth.api.signUpEmail({
          body: { name: input.name, email: input.email, password: input.password },
          headers: headersFrom(meta),
        });
      } catch (error) {
        const code =
          error instanceof APIError ? (error.body as { code?: string })?.code : undefined;
        // An existing account gets the same answer as a new one (no enumeration).
        if (code !== "USER_ALREADY_EXISTS" && code !== "USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL") {
          throw toAppError(error) ?? error;
        }
      }
      return { message: NEUTRAL.signUp };
    },

    async signIn(
      input: SignInRequest,
      meta: RequestMeta,
      options: { includeToken: boolean },
    ): Promise<SignInResult> {
      await consumeRateLimit(db, ipKey("sign-in", meta), RATE_LIMITS.signIn);
      await consumeRateLimit(db, `sign-in:email:${input.email}`, RATE_LIMITS.signIn);
      const result = await auth.api
        .signInEmail({
          body: { email: input.email, password: input.password, rememberMe: true },
          headers: headersFrom(meta),
          returnHeaders: true,
        })
        .catch((error: unknown) => {
          throw toAppError(error) ?? error;
        });
      const [session] = await db
        .select({ userId: sessions.userId, expiresAt: sessions.expiresAt })
        .from(sessions)
        .where(eq(sessions.token, result.response.token));
      if (!session) throw new AppError("INTERNAL_ERROR", "Sign-in could not be completed.");
      // Shown to admins as "Last sign-in".
      await db
        .update(users)
        .set({ lastActiveAt: sql`now()` })
        .where(eq(users.id, session.userId));
      const body: SignInResult["body"] = await buildSession(session.userId, session.expiresAt);
      if (options.includeToken) {
        const signed = result.headers.get("set-auth-token");
        if (signed) body.token = signed;
      }
      return { body, setCookies: options.includeToken ? [] : result.headers.getSetCookie() };
    },

    async signOut(headers: Headers): Promise<{ setCookies: string[] }> {
      try {
        const result = await auth.api.signOut({ headers, returnHeaders: true });
        return { setCookies: result.headers.getSetCookie() };
      } catch (error) {
        throw toAppError(error) ?? error;
      }
    },

    async verifyEmail(token: string, meta: RequestMeta) {
      await consumeRateLimit(db, ipKey("verify-email", meta), RATE_LIMITS.verifyToken);
      try {
        await auth.api.verifyEmail({ query: { token }, headers: headersFrom(meta) });
      } catch (error) {
        throw toAppError(error) ?? new AppError("VALIDATION_FAILED", INVALID_LINK);
      }
      return { message: "Your email is confirmed. You can sign in now." };
    },

    async resendVerification(email: string, meta: RequestMeta) {
      await consumeRateLimit(db, ipKey("resend-verification", meta), RATE_LIMITS.verificationEmail);
      await consumeRateLimit(
        db,
        `resend-verification:email:${email}`,
        RATE_LIMITS.verificationEmail,
      );
      const [user] = await db
        .select({ verified: users.emailVerified })
        .from(users)
        .where(eq(users.email, email));
      if (user && !user.verified) {
        await auth.api.sendVerificationEmail({ body: { email }, headers: headersFrom(meta) });
      }
      return { message: NEUTRAL.resend };
    },

    async requestPasswordReset(email: string, meta: RequestMeta) {
      await consumeRateLimit(db, ipKey("password-reset", meta), RATE_LIMITS.passwordReset);
      await consumeRateLimit(db, `password-reset:email:${email}`, RATE_LIMITS.passwordReset);
      try {
        await auth.api.requestPasswordReset({ body: { email }, headers: headersFrom(meta) });
      } catch (error) {
        // Unknown emails and delivery hiccups get the neutral answer too; real faults surface.
        if (!(error instanceof APIError)) throw error;
      }
      return { message: NEUTRAL.forgot };
    },

    async resetPassword(token: string, password: string, meta: RequestMeta) {
      await consumeRateLimit(db, ipKey("reset-password", meta), RATE_LIMITS.verifyToken);
      try {
        await auth.api.resetPassword({
          body: { token, newPassword: password },
          headers: headersFrom(meta),
        });
      } catch (error) {
        throw toAppError(error) ?? error;
      }
      return { message: "Your password has been changed. Sign in with your new password." };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
