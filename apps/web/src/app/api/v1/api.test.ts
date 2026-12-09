import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { runMigrations } from "@repo/db";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as adminUser from "./admin/users/[userId]/route";
import * as resendInvite from "./admin/users/[userId]/invite/route";
import * as inviteUser from "./admin/users/invite/route";
import * as adminUsers from "./admin/users/route";
import * as resetPassword from "./auth/reset-password/route";
import * as auditLogs from "./admin/audit-logs/route";
import * as session from "./auth/session/route";
import * as signIn from "./auth/sign-in/route";
import * as signOut from "./auth/sign-out/route";
import * as signUp from "./auth/sign-up/route";
import * as me from "./me/route";
import * as health from "./health/route";
import * as ready from "./health/ready/route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection: async () => undefined,
}));

// HTTP-level checks of the /api/v1 routes: envelopes, auth, role protection and CSRF.
const ORIGIN = "http://localhost:3000";
const noParams = { params: Promise.resolve({}) };
let ip = 0;

function request(
  path: string,
  init: { method?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({ "x-forwarded-for": `198.51.100.${++ip % 250}`, ...init.headers });
  if (init.body !== undefined) headers.set("content-type", "application/json");
  if (init.method && init.method !== "GET" && !headers.has("origin")) headers.set("origin", ORIGIN);
  return new Request(`${ORIGIN}/api/v1${path}`, {
    method: init.method ?? "GET",
    headers,
    body:
      init.body === undefined
        ? undefined
        : typeof init.body === "string"
          ? init.body
          : JSON.stringify(init.body),
  });
}

async function login(local: string) {
  const response = await signIn.POST(
    request("/auth/sign-in", {
      method: "POST",
      body: { email: seedEmail(local), password: SEED_PASSWORD },
    }),
    noParams,
  );
  expect(response.status).toBe(200);
  const cookie = response.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  return {
    cookie,
    body: (await response.json()) as { data: { user: { id: string; role: string } } },
  };
}

let consoleInfo: { mock: { calls: unknown[][] } };

beforeAll(async () => {
  consoleInfo = vi.spyOn(console, "info").mockImplementation(() => undefined);
  await runMigrations(getDatabaseHandle());
  await seedDevelopmentData(getCore().db);
}, 60_000);

describe("health", () => {
  it("answers liveness and readiness (configuration valid, database reachable)", async () => {
    const live = await health.GET(request("/health"));
    expect(live.status).toBe(200);
    const response = await ready.GET(request("/health/ready"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { data: { status: string; checks: unknown } };
    expect(body.data.status).toBe("ready");
    expect(body.data.checks).toEqual({ config: "ok", database: "ok" });
  });
});

describe("envelopes and validation", () => {
  it("returns 401 with the error envelope and a request id when signed out", async () => {
    const response = await me.GET(
      request("/me", { headers: { "x-request-id": "test-request-0001" } }),
      noParams,
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("x-request-id")).toBe("test-request-0001");
    expect(await response.json()).toEqual({
      error: {
        code: "UNAUTHENTICATED",
        message: expect.any(String),
        requestId: "test-request-0001",
      },
    });
  });

  it("returns field details for invalid input", async () => {
    const response = await signIn.POST(
      request("/auth/sign-in", { method: "POST", body: { email: "nope" } }),
      noParams,
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { code: string; details: Record<string, string[]> };
    };
    expect(body.error.code).toBe("VALIDATION_FAILED");
    expect(Object.keys(body.error.details)).toEqual(expect.arrayContaining(["email", "password"]));
  });

  it("rejects malformed JSON", async () => {
    const response = await signUp.POST(
      request("/auth/sign-up", { method: "POST", body: "{not json" }),
      noParams,
    );
    expect(response.status).toBe(400);
  });

  it("strips a client-supplied role from sign-up (strict contract) and answers neutrally", async () => {
    const response = await signUp.POST(
      request("/auth/sign-up", {
        method: "POST",
        body: {
          name: "New Person",
          email: "new.person@example.com",
          password: "a long enough password",
          acceptTerms: true,
          role: "super_admin",
        },
      }),
      noParams,
    );
    expect(response.status).toBe(202);
  });
});

describe("sessions", () => {
  it("refuses an unconfirmed account with EMAIL_NOT_VERIFIED, not a server error", async () => {
    const account = { email: "unconfirmed@example.com", password: "a long enough password" };
    const created = await signUp.POST(
      request("/auth/sign-up", {
        method: "POST",
        body: { name: "Not Yet", ...account, acceptTerms: true },
      }),
      noParams,
    );
    expect(created.status).toBe(202);
    const response = await signIn.POST(
      request("/auth/sign-in", { method: "POST", body: account }),
      noParams,
    );
    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      "EMAIL_NOT_VERIFIED",
    );
  });

  it("signs in with an httpOnly cookie for web clients, without a token in the body", async () => {
    const response = await signIn.POST(
      request("/auth/sign-in", {
        method: "POST",
        body: { email: seedEmail("ananya.rao"), password: SEED_PASSWORD },
      }),
      noParams,
    );
    const body = (await response.json()) as { data: { token?: string; user: { role: string } } };
    expect(body.data.user.role).toBe("student");
    expect(body.data.token).toBeUndefined();
    expect(response.headers.getSetCookie().join(";")).toMatch(/HttpOnly/i);
  });

  it("gives mobile clients a bearer token that works on other endpoints", async () => {
    const response = await signIn.POST(
      request("/auth/sign-in", {
        method: "POST",
        headers: { "x-client-platform": "mobile" },
        body: { email: seedEmail("rahul.verma"), password: SEED_PASSWORD },
      }),
      noParams,
    );
    const { data } = (await response.json()) as { data: { token: string } };
    expect(response.headers.getSetCookie()).toEqual([]);
    const profile = await me.GET(
      request("/me", { headers: { authorization: `Bearer ${data.token}` } }),
      noParams,
    );
    expect(profile.status).toBe(200);
  });

  it("signs out so the cookie stops working", async () => {
    const { cookie } = await login("kavya.nair");
    expect(
      (await session.GET(request("/auth/session", { headers: { cookie } }), noParams)).status,
    ).toBe(200);
    expect(
      (
        await signOut.POST(
          request("/auth/sign-out", { method: "POST", headers: { cookie } }),
          noParams,
        )
      ).status,
    ).toBe(200);
    expect(
      (await session.GET(request("/auth/session", { headers: { cookie } }), noParams)).status,
    ).toBe(401);
  });
});

describe("role protection", () => {
  it.each(["ananya.rao", "meera.iyer"])("forbids admin endpoints for %s", async (local) => {
    const { cookie } = await login(local);
    expect(
      (await adminUsers.GET(request("/admin/users", { headers: { cookie } }), noParams)).status,
    ).toBe(403);
    expect(
      (await auditLogs.GET(request("/admin/audit-logs", { headers: { cookie } }), noParams)).status,
    ).toBe(403);
  });

  it("lets admins list users with the list envelope", async () => {
    const { cookie } = await login("admin");
    const response = await adminUsers.GET(
      request("/admin/users?role=instructor&limit=1", { headers: { cookie } }),
      noParams,
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      data: { role: string }[];
      page: { nextCursor: string | null };
    };
    expect(body.data).toHaveLength(1);
    expect(body.data[0]!.role).toBe("instructor");
    expect(body.page.nextCursor).toEqual(expect.any(String));
  });

  it("returns 400 for a malformed user id and 404 for an unknown one", async () => {
    const { cookie } = await login("admin");
    const bad = await adminUser.GET(request("/admin/users/abc", { headers: { cookie } }), {
      params: Promise.resolve({ userId: "abc" }),
    });
    expect(bad.status).toBe(400);
    const unknownId = "00000000-0000-4000-8000-000000000123";
    const missing = await adminUser.GET(
      request(`/admin/users/${unknownId}`, { headers: { cookie } }),
      {
        params: Promise.resolve({ userId: unknownId }),
      },
    );
    expect(missing.status).toBe(404);
  });
});

describe("CSRF protection", () => {
  it("blocks cookie-authenticated mutations from another origin and allows our own", async () => {
    const admin = await login("admin");
    const student = await login("sneha.patil");
    const target = student.body.data.user.id;
    const params = { params: Promise.resolve({ userId: target }) };
    const body = { role: "instructor", reason: "Joining the teaching team" };

    const forged = await adminUser.PATCH(
      request(`/admin/users/${target}`, {
        method: "PATCH",
        body,
        headers: { cookie: admin.cookie, origin: "https://evil.example" },
      }),
      params,
    );
    expect(forged.status).toBe(403);

    const missingOrigin = new Request(`${ORIGIN}/api/v1/admin/users/${target}`, {
      method: "PATCH",
      headers: { cookie: admin.cookie, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    expect((await adminUser.PATCH(missingOrigin, params)).status).toBe(403);

    const ok = await adminUser.PATCH(
      request(`/admin/users/${target}`, {
        method: "PATCH",
        body,
        headers: { cookie: admin.cookie },
      }),
      params,
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { data: { role: string } }).data.role).toBe("instructor");
  });
});

describe("instructor invites", () => {
  let admin: Awaited<ReturnType<typeof login>>;
  beforeAll(async () => {
    admin = await login("admin");
  });

  /** The development email provider logs messages; the latest invite token for an address. */
  function latestInviteToken(email: string): string {
    const line = consoleInfo.mock.calls
      .map((args) => String(args[0]))
      .reverse()
      .find((text) => text.startsWith(`[email:invite] to=${email} `));
    const match = line && /token=([^\s&]+)&invite=1/.exec(line);
    if (!match?.[1]) throw new Error(`No invite email for ${email}`);
    return decodeURIComponent(match[1]);
  }

  it("lets an admin invite and resend, and the link sets the first password", async () => {
    const { cookie } = admin;
    const email = "invited.teacher@example.com";
    const created = await inviteUser.POST(
      request("/admin/users/invite", {
        method: "POST",
        body: { name: "Invited Teacher", email, role: "instructor" },
        headers: { cookie },
      }),
      noParams,
    );
    expect(created.status).toBe(201);
    const user = ((await created.json()) as { data: { id: string; invitePending: boolean } }).data;
    expect(user.invitePending).toBe(true);
    const first = latestInviteToken(email);

    const params = { params: Promise.resolve({ userId: user.id }) };
    const resent = await resendInvite.POST(
      request(`/admin/users/${user.id}/invite`, { method: "POST", headers: { cookie } }),
      params,
    );
    expect(resent.status).toBe(200);
    const second = latestInviteToken(email);
    expect(second).not.toBe(first);

    const password = "a brand new teaching password";
    const stale = await resetPassword.POST(
      request("/auth/reset-password", { method: "POST", body: { token: first, password } }),
      noParams,
    );
    expect(stale.status).toBe(400);
    const accepted = await resetPassword.POST(
      request("/auth/reset-password", { method: "POST", body: { token: second, password } }),
      noParams,
    );
    expect(accepted.status).toBe(200);

    const signedIn = await signIn.POST(
      request("/auth/sign-in", { method: "POST", body: { email, password } }),
      noParams,
    );
    expect(signedIn.status).toBe(200);

    const again = await resendInvite.POST(
      request(`/admin/users/${user.id}/invite`, { method: "POST", headers: { cookie } }),
      params,
    );
    expect(again.status).toBe(422);
  });

  it("answers 409 for an existing email and 400 for a non-instructor role", async () => {
    const { cookie } = admin;
    const duplicate = await inviteUser.POST(
      request("/admin/users/invite", {
        method: "POST",
        body: { name: "Sneha", email: seedEmail("sneha.patil"), role: "instructor" },
        headers: { cookie },
      }),
      noParams,
    );
    expect(duplicate.status).toBe(409);
    const adminRole = await inviteUser.POST(
      request("/admin/users/invite", {
        method: "POST",
        body: { name: "Boss", email: "boss@example.com", role: "super_admin" },
        headers: { cookie },
      }),
      noParams,
    );
    expect(adminRole.status).toBe(400);
  });

  it.each(["ananya.rao", "meera.iyer"])("forbids invites for %s", async (local) => {
    const { cookie } = await login(local);
    const response = await inviteUser.POST(
      request("/admin/users/invite", {
        method: "POST",
        body: { name: "Sneaky", email: "sneaky@example.com", role: "instructor" },
        headers: { cookie },
      }),
      noParams,
    );
    expect(response.status).toBe(403);
    const target = admin.body.data.user.id;
    const resend = await resendInvite.POST(
      request(`/admin/users/${target}/invite`, { method: "POST", headers: { cookie } }),
      { params: Promise.resolve({ userId: target }) },
    );
    expect(resend.status).toBe(403);
  });
});
