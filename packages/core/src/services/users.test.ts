import { auditLogs, instructors, profiles, verifications } from "@repo/db";
import { and, eq, like } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Actor } from "../auth/context";
import { isAppError } from "../errors";
import {
  createSignedInUser,
  createTestCore,
  meta,
  TEST_PASSWORD,
  tokenFromLatestEmail,
  type TestCore,
} from "../testing/harness";
import { inviteLink } from "./users";

let core: TestCore;
let admin: Actor;
let instructor: Actor;
let student: Actor;

beforeAll(async () => {
  core = await createTestCore();
  admin = (await createSignedInUser(core, "admin@example.com", "super_admin")).actor;
  instructor = (await createSignedInUser(core, "teacher@example.com", "instructor")).actor;
  student = (await createSignedInUser(core, "learner@example.com")).actor;
}, 60_000);
afterAll(async () => core?.handle.close());

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (isAppError(error)) return error.code;
    throw error;
  }
}

const invite = (email: string, name = "New Teacher") =>
  core.users.invite(admin, { name, email, role: "instructor" }, meta());

const signIn = (email: string, password = TEST_PASSWORD) =>
  core.authService.signIn({ email, password }, meta(), { includeToken: false });

const inviteEmails = (to: string) => core.outbox.filter((m) => m.to === to && m.tag === "invite");

describe("inviteLink", () => {
  it("adds invite=1 with the right separator", () => {
    expect(inviteLink("https://x.test/reset-password?token=abc")).toBe(
      "https://x.test/reset-password?token=abc&invite=1",
    );
    expect(inviteLink("https://x.test/reset/abc")).toBe("https://x.test/reset/abc?invite=1");
  });
});

describe("instructor invites", () => {
  it("creates an instructor who can sign in only after choosing a password from the link", async () => {
    const created = await invite("new.teacher@example.com");
    expect(created).toMatchObject({
      email: "new.teacher@example.com",
      role: "instructor",
      status: "active",
      emailVerified: true,
      invitePending: true,
    });
    expect(
      await core.db.select().from(profiles).where(eq(profiles.userId, created.id)),
    ).toHaveLength(1);
    expect(
      await core.db.select().from(instructors).where(eq(instructors.userId, created.id)),
    ).toHaveLength(1);

    const [message] = inviteEmails(created.email);
    expect(message?.subject).toContain("invited to teach on Test Yoga");
    expect(message?.text).toContain("expires in 7 days");
    expect(message?.text).toMatch(/reset-password\?token=[^&\s]+&invite=1/);

    const [row] = await core.db
      .select()
      .from(verifications)
      .where(eq(verifications.value, created.id));
    const days = (row!.expiresAt.getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);

    // No password yet: every sign-in fails.
    expect(await code(signIn(created.email))).toBe("UNAUTHENTICATED");

    const token = tokenFromLatestEmail(core, created.email, "invite");
    expect(token.length).toBeGreaterThanOrEqual(24);
    await core.authService.resetPassword(token, TEST_PASSWORD, meta());

    const session = await signIn(created.email);
    expect(session.body.user.role).toBe("instructor");
    expect((await core.users.get(admin, created.id)).invitePending).toBe(false);
    // The link is single use.
    expect(await code(core.authService.resetPassword(token, "another long password", meta()))).toBe(
      "VALIDATION_FAILED",
    );
  });

  it("refuses everyone except a super admin", async () => {
    for (const actor of [instructor, student]) {
      expect(
        await code(
          core.users.invite(
            actor,
            { name: "X", email: "x@example.com", role: "instructor" },
            meta(),
          ),
        ),
      ).toBe("FORBIDDEN");
    }
    // A role that somehow holds users.manage is still not a super admin.
    const elevated: Actor = { ...instructor, permissions: admin.permissions };
    expect(
      await code(
        core.users.invite(
          elevated,
          { name: "X", email: "x@example.com", role: "instructor" },
          meta(),
        ),
      ),
    ).toBe("FORBIDDEN");
    expect(await code(core.users.resendInvite(student, admin.userId, meta()))).toBe("FORBIDDEN");
    expect(inviteEmails("x@example.com")).toHaveLength(0);
  });

  it("answers CONFLICT for an email that already has an account", async () => {
    const error = await core.users
      .invite(admin, { name: "Learner", email: "learner@example.com", role: "instructor" }, meta())
      .catch((e: unknown) => e);
    expect(isAppError(error) && error.code).toBe("CONFLICT");
    expect((error as Error).message).toBe(
      "An account with this email already exists. Change its role instead.",
    );
    expect(inviteEmails("learner@example.com")).toHaveLength(0);
  });

  it("sends nothing and keeps nothing when the transaction fails", async () => {
    const original = core.db.transaction.bind(core.db);
    const spy = vi.spyOn(core.db, "transaction").mockImplementationOnce(((
      run: (tx: unknown) => Promise<unknown>,
    ) =>
      original(async (tx) => {
        await run(tx);
        throw new Error("simulated failure after the writes");
      })) as typeof core.db.transaction);
    await expect(invite("rollback@example.com")).rejects.toThrow("simulated failure");
    spy.mockRestore();
    expect(inviteEmails("rollback@example.com")).toHaveLength(0);
    const { data } = await core.users.list(admin, { limit: 10, q: "rollback@" });
    expect(data).toHaveLength(0);
  });

  it("resends a pending invite and invalidates the old link", async () => {
    const created = await invite("resend.me@example.com", "Resend Me");
    const first = tokenFromLatestEmail(core, created.email, "invite");
    const resent = await core.users.resendInvite(admin, created.id, meta());
    expect(resent.invitePending).toBe(true);
    const second = tokenFromLatestEmail(core, created.email, "invite");
    expect(second).not.toBe(first);
    expect(inviteEmails(created.email)).toHaveLength(2);

    const rows = await core.db
      .select()
      .from(verifications)
      .where(
        and(
          eq(verifications.value, created.id),
          like(verifications.identifier, "reset-password:%"),
        ),
      );
    expect(rows).toHaveLength(1);

    expect(await code(core.authService.resetPassword(first, TEST_PASSWORD, meta()))).toBe(
      "VALIDATION_FAILED",
    );
    await core.authService.resetPassword(second, TEST_PASSWORD, meta());
    expect((await signIn(created.email)).body.user.email).toBe(created.email);

    // Once the password is set there is nothing to resend.
    expect(await code(core.users.resendInvite(admin, created.id, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION",
    );
    expect(await code(core.users.resendInvite(admin, student.userId, meta()))).toBe(
      "BUSINESS_RULE_VIOLATION",
    );
    expect(
      await code(core.users.resendInvite(admin, "00000000-0000-4000-8000-000000000001", meta())),
    ).toBe("NOT_FOUND");
  });

  it("records invites and resends in the audit log", async () => {
    const created = await invite("audited@example.com", "Audited Teacher");
    await core.users.resendInvite(admin, created.id, meta());
    const entries = await core.db
      .select()
      .from(auditLogs)
      .where(eq(auditLogs.entityId, created.id));
    expect(entries.map((e) => e.action).sort()).toEqual(["user.invite_resent", "user.invited"]);
    expect(entries.every((e) => e.actorId === admin.userId)).toBe(true);
    const invited = entries.find((e) => e.action === "user.invited");
    expect(invited?.after).toMatchObject({ email: "audited@example.com", role: "instructor" });
    // The token never reaches the audit log.
    expect(JSON.stringify(entries)).not.toContain(
      tokenFromLatestEmail(core, created.email, "invite"),
    );
  });

  it("shows invitePending in the admin list", async () => {
    const { data } = await core.users.list(admin, { limit: 50 });
    expect(data.find((u) => u.email === "learner@example.com")?.invitePending).toBe(false);
    expect(data.find((u) => u.email === "audited@example.com")?.invitePending).toBe(true);
  });

  it("rate limits invites per admin", async () => {
    const other = (await createSignedInUser(core, "busy.admin@example.com", "super_admin")).actor;
    const results: string[] = [];
    for (let i = 0; i < 21; i++) {
      results.push(
        await code(
          core.users.invite(
            other,
            { name: `Bulk ${i}`, email: `bulk${i}@example.com`, role: "instructor" },
            meta(),
          ),
        ),
      );
    }
    expect(results.slice(0, 20).every((r) => r === "OK")).toBe(true);
    expect(results[20]).toBe("RATE_LIMITED");
  }, 30_000);
});
