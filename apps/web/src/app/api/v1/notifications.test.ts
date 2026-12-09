import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { runMigrations } from "@repo/db";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import * as appleSiteAssociation from "@/app/.well-known/apple-app-site-association/route";
import * as assetLinks from "@/app/.well-known/assetlinks.json/route";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as signIn from "./auth/sign-in/route";
import * as notificationsCron from "./internal/cron/notifications/route";
import * as attendance from "./me/attendance/route";
import * as inbox from "./me/notifications/route";
import * as markRead from "./me/notifications/read/route";
import * as pushToken from "./me/push-tokens/[token]/route";
import * as pushTokens from "./me/push-tokens/route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection: async () => undefined,
}));

// HTTP-level checks of the mobile-facing routes added in Phase 6: push registration, the inbox,
// attendance history, the notifications cron and the universal-link files.
const ORIGIN = "http://localhost:3000";
const TOKEN = "ExponentPushToken[webRouteTestDevice01]";
let ip = 0;
type Auth = { cookie?: string; token?: string };
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

function request(
  path: string,
  auth: Auth,
  init: { method?: string; body?: object; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({ "x-forwarded-for": `203.0.113.${++ip % 250}`, ...init.headers });
  if (auth.cookie) headers.set("cookie", auth.cookie);
  if (auth.token) headers.set("authorization", `Bearer ${auth.token}`);
  if (init.body) headers.set("content-type", "application/json");
  return new Request(`${ORIGIN}/api/v1${path}`, {
    method: init.method ?? "GET",
    headers,
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
}

async function login(local: string, mobile: boolean): Promise<Auth> {
  const response = await signIn.POST(
    request(
      "/auth/sign-in",
      {},
      {
        method: "POST",
        body: { email: seedEmail(local), password: SEED_PASSWORD },
        headers: mobile ? { "x-client-platform": "mobile" } : { origin: ORIGIN },
      },
    ),
    params({}),
  );
  expect(response.status).toBe(200);
  if (mobile) return { token: ((await response.json()) as { data: { token: string } }).data.token };
  return {
    cookie: response.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; "),
  };
}

const errorCode = async (response: Response) =>
  ((await response.json()) as { error: { code: string } }).error.code;

let ananyaMobile: Auth;
let ananyaWeb: Auth;
let meeraMobile: Auth;

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await runMigrations(getDatabaseHandle());
  await seedDevelopmentData(getCore().db);
  [ananyaMobile, ananyaWeb, meeraMobile] = await Promise.all([
    login("ananya.rao", true),
    login("ananya.rao", false),
    login("meera.iyer", true),
  ]);
}, 60_000);

describe("push registration", () => {
  it("registers and removes a device for a bearer-token session", async () => {
    const register = await pushTokens.POST(
      request("/me/push-tokens", ananyaMobile, {
        method: "POST",
        body: { token: TOKEN, platform: "ios", deviceName: "Test iPhone" },
      }),
      params({}),
    );
    expect(register.status).toBe(200);
    expect(((await register.json()) as { data: { platform: string } }).data.platform).toBe("ios");

    const remove = await pushToken.DELETE(
      request(`/me/push-tokens/${encodeURIComponent(TOKEN)}`, ananyaMobile, { method: "DELETE" }),
      params({ token: encodeURIComponent(TOKEN) }),
    );
    expect(((await remove.json()) as { data: { removed: boolean } }).data.removed).toBe(true);
  });

  it("refuses anonymous callers, malformed tokens and cross-site cookie requests", async () => {
    const body = { token: TOKEN, platform: "android" };
    expect(
      (await pushTokens.POST(request("/me/push-tokens", {}, { method: "POST", body }), params({})))
        .status,
    ).toBe(401);
    const malformed = await pushTokens.POST(
      request("/me/push-tokens", ananyaMobile, {
        method: "POST",
        body: { token: "not-a-token", platform: "ios" },
      }),
      params({}),
    );
    expect(malformed.status).toBe(400);
    const crossSite = await pushTokens.POST(
      request("/me/push-tokens", ananyaWeb, {
        method: "POST",
        body,
        headers: { origin: "https://evil.example" },
      }),
      params({}),
    );
    expect(await errorCode(crossSite)).toBe("FORBIDDEN");
  });
});

describe("inbox", () => {
  it("lists the caller's notifications with paths and marks them read", async () => {
    const list = await inbox.GET(request("/me/notifications?limit=50", ananyaMobile), params({}));
    expect(list.status).toBe(200);
    const page = (await list.json()) as {
      data: { id: string; path: string | null }[];
      page: { nextCursor: string | null };
      unreadCount: number;
    };
    expect(page.data.length).toBeGreaterThan(0);
    expect(page.unreadCount).toBeGreaterThan(0);

    const read = await markRead.POST(
      request("/me/notifications/read", ananyaMobile, { method: "POST", body: { all: true } }),
      params({}),
    );
    expect(((await read.json()) as { data: { unreadCount: number } }).data.unreadCount).toBe(0);
    const bad = await markRead.POST(
      request("/me/notifications/read", ananyaMobile, { method: "POST", body: { ids: [] } }),
      params({}),
    );
    expect(bad.status).toBe(400);
  });
});

describe("attendance history", () => {
  it("returns a student's records with a summary, and is closed to instructors", async () => {
    const mine = await attendance.GET(request("/me/attendance?limit=5", ananyaMobile), params({}));
    expect(mine.status).toBe(200);
    const body = (await mine.json()) as {
      data: { batch: { name: string } }[];
      summary: { total: number };
    };
    expect(body.summary.total).toBeGreaterThan(0);
    expect(body.data.length).toBeLessThanOrEqual(5);
    expect((await attendance.GET(request("/me/attendance", meeraMobile), params({}))).status).toBe(
      403,
    );
  });
});

describe("unconfigured endpoints stay closed", () => {
  it("hides the notifications cron without the secret and the link files without app ids", async () => {
    expect((await notificationsCron.GET(new Request(`${ORIGIN}/x`))).status).toBe(404);
    expect((await appleSiteAssociation.GET()).status).toBe(404);
    expect((await assetLinks.GET()).status).toBe(404);
  });
});
