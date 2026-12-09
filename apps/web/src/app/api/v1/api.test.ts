import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { runMigrations } from "@repo/db";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as adminUser from "./admin/users/[userId]/route";
import * as adminUsers from "./admin/users/route";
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

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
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
