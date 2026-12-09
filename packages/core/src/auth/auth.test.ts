import { accounts, instructors, profiles, students, users } from "@repo/db";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, onTestFinished, vi } from "vitest";
import { AppError } from "../errors";
import {
  cookieHeader,
  createSignedInUser,
  createTestCore,
  meta,
  TEST_PASSWORD,
  tokenFromLatestEmail,
  type TestCore,
} from "../testing/harness";

let core: TestCore;
beforeAll(async () => {
  core = await createTestCore();
}, 60_000);
afterAll(async () => core?.handle.close());

async function expectAppError(promise: Promise<unknown>, code: string) {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  return error as AppError;
}

describe("registration", () => {
  it("creates a student with a profile and student record, and sends a verification email", async () => {
    const result = await core.authService.signUp(
      { name: "Asha Rao", email: "asha@example.com", password: TEST_PASSWORD },
      meta(),
    );
    expect(result.message).toMatch(/confirm/i);
    const [user] = await core.db.select().from(users).where(eq(users.email, "asha@example.com"));
    expect(user).toMatchObject({ role: "student", status: "active", emailVerified: false });
    expect(await core.db.select().from(profiles).where(eq(profiles.userId, user!.id))).toHaveLength(
      1,
    );
    expect(await core.db.select().from(students).where(eq(students.userId, user!.id))).toHaveLength(
      1,
    );
    expect(core.outbox.some((m) => m.to === "asha@example.com" && m.tag === "verify-email")).toBe(
      true,
    );
  });

  it("stores a password hash, never the password", async () => {
    const [user] = await core.db.select().from(users).where(eq(users.email, "asha@example.com"));
    const [account] = await core.db.select().from(accounts).where(eq(accounts.userId, user!.id));
    expect(account!.password).toBeTruthy();
    expect(account!.password).not.toContain(TEST_PASSWORD);
  });

  it("gives the same answer for an existing email and creates no second account", async () => {
    const result = await core.authService.signUp(
      { name: "Someone Else", email: "asha@example.com", password: "another long password" },
      meta(),
    );
    expect(result.message).toMatch(/confirm/i);
    expect(
      await core.db.select().from(users).where(eq(users.email, "asha@example.com")),
    ).toHaveLength(1);
  });

  it("ignores a role sent by the client", async () => {
    await core.auth.api.signUpEmail({
      body: {
        name: "Mallory",
        email: "mallory@example.com",
        password: TEST_PASSWORD,
        role: "super_admin",
      } as never,
    });
    const [user] = await core.db.select().from(users).where(eq(users.email, "mallory@example.com"));
    expect(user?.role).toBe("student");
  });
});

describe("email verification and login", () => {
  it("refuses sign-in until the email is verified", async () => {
    await expectAppError(
      core.authService.signIn({ email: "asha@example.com", password: TEST_PASSWORD }, meta(), {
        includeToken: false,
      }),
      "EMAIL_NOT_VERIFIED",
    );
  });

  it("rejects an invalid verification token", async () => {
    await expectAppError(
      core.authService.verifyEmail("not-a-real-token-1234567890", meta()),
      "VALIDATION_FAILED",
    );
  });

  it("verifies with the emailed token, then signs in with a session cookie", async () => {
    await core.authService.verifyEmail(
      tokenFromLatestEmail(core, "asha@example.com", "verify-email"),
      meta(),
    );
    const result = await core.authService.signIn(
      { email: "asha@example.com", password: TEST_PASSWORD },
      meta(),
      {
        includeToken: false,
      },
    );
    expect(result.body.user).toMatchObject({
      email: "asha@example.com",
      role: "student",
      emailVerified: true,
    });
    expect(result.body.permissions).toContain("classes.join");
    expect(result.body.token).toBeUndefined();
    const sessionCookie = result.setCookies.find((c) => c.startsWith("drona.session_token="));
    expect(sessionCookie).toMatch(/HttpOnly/i);
    expect(sessionCookie).toMatch(/SameSite=Lax/i);
    const actor = await core.authService.resolveActor(cookieHeader(result.setCookies));
    expect(actor?.email).toBe("asha@example.com");
    const [user] = await core.db.select().from(users).where(eq(users.email, "asha@example.com"));
    expect(user?.lastActiveAt).toBeInstanceOf(Date);
  });

  it("returns a signed bearer token to mobile clients that authenticates requests", async () => {
    const result = await core.authService.signIn(
      { email: "asha@example.com", password: TEST_PASSWORD },
      meta(),
      {
        includeToken: true,
      },
    );
    expect(result.body.token).toBeTruthy();
    expect(result.setCookies).toEqual([]);
    const actor = await core.authService.resolveActor(
      new Headers({ authorization: `Bearer ${result.body.token}` }),
    );
    expect(actor?.email).toBe("asha@example.com");
  });

  it("rejects an unsigned or forged bearer token", async () => {
    const result = await core.authService.signIn(
      { email: "asha@example.com", password: TEST_PASSWORD },
      meta(),
      {
        includeToken: true,
      },
    );
    const rawToken = result.body.token!.split(".")[0]!;
    expect(
      await core.authService.resolveActor(new Headers({ authorization: `Bearer ${rawToken}` })),
    ).toBeNull();
    expect(
      await core.authService.resolveActor(
        new Headers({ authorization: `Bearer ${rawToken}.forged-signature` }),
      ),
    ).toBeNull();
  });

  it("uses one message for a wrong password and an unknown email", async () => {
    const wrong = await expectAppError(
      core.authService.signIn(
        { email: "asha@example.com", password: "wrong password here" },
        meta(),
        {
          includeToken: false,
        },
      ),
      "UNAUTHENTICATED",
    );
    const unknown = await expectAppError(
      core.authService.signIn(
        { email: "nobody@example.com", password: "wrong password here" },
        meta(),
        {
          includeToken: false,
        },
      ),
      "UNAUTHENTICATED",
    );
    expect(wrong.message).toBe(unknown.message);
  });

  it("rate limits repeated sign-in attempts from one address", async () => {
    // Fixed one-minute windows: pin the clock mid-minute so the attempts never straddle a boundary.
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-03-02T10:00:20Z") });
    onTestFinished(() => {
      vi.useRealTimers();
    });
    const ip = "203.0.113.50";
    for (let i = 0; i < 5; i++) {
      await core.authService
        .signIn({ email: `rl${i}@example.com`, password: "wrong password here" }, meta(ip), {
          includeToken: false,
        })
        .catch(() => undefined);
    }
    const error = await expectAppError(
      core.authService.signIn(
        { email: "rl9@example.com", password: "wrong password here" },
        meta(ip),
        {
          includeToken: false,
        },
      ),
      "RATE_LIMITED",
    );
    expect(error.retryAfter).toBeGreaterThan(0);
  });
});

describe("logout", () => {
  it("ends the session so the cookie no longer authenticates", async () => {
    const { headers } = await createSignedInUser(core, "logout@example.com");
    expect(await core.authService.resolveActor(headers)).not.toBeNull();
    const { setCookies } = await core.authService.signOut(headers);
    expect(setCookies.some((c) => c.startsWith("drona.session_token="))).toBe(true);
    expect(await core.authService.resolveActor(headers)).toBeNull();
  });
});

describe("password reset", () => {
  it("answers the same for unknown emails and sends nothing", async () => {
    const before = core.outbox.length;
    const result = await core.authService.requestPasswordReset("ghost@example.com", meta());
    expect(result.message).toMatch(/if an account exists/i);
    expect(core.outbox.length).toBe(before);
  });

  it("resets with the emailed token, revokes sessions and retires the old password", async () => {
    const { headers } = await createSignedInUser(core, "reset@example.com");
    await core.authService.requestPasswordReset("reset@example.com", meta());
    const token = tokenFromLatestEmail(core, "reset@example.com", "reset-password");
    await core.authService.resetPassword(token, "a brand new passphrase", meta());

    expect(await core.authService.resolveActor(headers)).toBeNull();
    await expectAppError(
      core.authService.signIn({ email: "reset@example.com", password: TEST_PASSWORD }, meta(), {
        includeToken: false,
      }),
      "UNAUTHENTICATED",
    );
    const ok = await core.authService.signIn(
      { email: "reset@example.com", password: "a brand new passphrase" },
      meta(),
      {
        includeToken: false,
      },
    );
    expect(ok.body.user.email).toBe("reset@example.com");
    // Tokens are single use.
    await expectAppError(
      core.authService.resetPassword(token, "yet another passphrase", meta()),
      "VALIDATION_FAILED",
    );
  });
});

describe("suspension", () => {
  it("revokes sessions and blocks new sign-ins", async () => {
    const admin = await createSignedInUser(core, "admin-suspend@example.com", "super_admin");
    const student = await createSignedInUser(core, "suspend-me@example.com");
    await core.users.update(
      admin.actor,
      student.userId,
      { status: "suspended", reason: "Testing suspension" },
      meta(),
    );

    expect(await core.authService.resolveActor(student.headers)).toBeNull();
    await expectAppError(
      core.authService.signIn(
        { email: "suspend-me@example.com", password: TEST_PASSWORD },
        meta(),
        {
          includeToken: false,
        },
      ),
      "FORBIDDEN",
    );
  });
});

describe("role records", () => {
  it("creates an instructor record when an admin makes someone an instructor", async () => {
    const admin = await createSignedInUser(core, "admin-roles@example.com", "super_admin");
    const target = await createSignedInUser(core, "future-teacher@example.com");
    const updated = await core.users.update(
      admin.actor,
      target.userId,
      { role: "instructor", reason: "New hire" },
      meta(),
    );
    expect(updated.role).toBe("instructor");
    expect(
      await core.db.select().from(instructors).where(eq(instructors.userId, target.userId)),
    ).toHaveLength(1);
    const actor = await core.authService.resolveActor(target.headers);
    expect(actor?.role).toBe("instructor");
    expect(actor?.permissions.has("classes.manage_assigned")).toBe(true);
    expect(actor?.permissions.has("classes.join")).toBe(false);
  });
});
