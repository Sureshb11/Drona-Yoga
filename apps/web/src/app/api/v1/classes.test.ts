import { createHash } from "node:crypto";
import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { batches, classSessions, runMigrations, users } from "@repo/db";
import { eq } from "drizzle-orm";
import { AccessToken } from "livekit-server-sdk";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as signIn from "./auth/sign-in/route";
import * as classControls from "./classes/[classId]/controls/route";
import * as classJoin from "./classes/[classId]/join/route";
import * as classParticipant from "./classes/[classId]/participants/[userId]/route";
import * as classDetail from "./classes/[classId]/route";
import * as classStart from "./classes/[classId]/start/route";
import * as classList from "./classes/route";
import * as closeClasses from "./internal/cron/close-classes/route";
import * as livekitWebhook from "./webhooks/livekit/route";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection: async () => undefined,
}));

// HTTP-level checks of the classroom routes. LiveKit credentials are test values (see
// vitest.config.ts); these tests stop before any call to LiveKit Cloud.
const ORIGIN = "http://localhost:3000";
const KEY = "APIwebtest";
const SECRET = "web-test-livekit-secret-long-enough";
let ip = 0;
type Auth = { cookie?: string; token?: string };
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

function request(
  path: string,
  auth: Auth,
  init: { method?: string; body?: object | string; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({ "x-forwarded-for": `198.51.100.${++ip % 250}`, ...init.headers });
  if (auth.cookie) headers.set("cookie", auth.cookie);
  if (auth.token) headers.set("authorization", `Bearer ${auth.token}`);
  if (init.method && init.method !== "GET" && !headers.has("origin")) headers.set("origin", ORIGIN);
  let body: string | undefined;
  if (typeof init.body === "string") body = init.body;
  else if (init.body !== undefined) {
    headers.set("content-type", "application/json");
    body = JSON.stringify(init.body);
  }
  return new Request(`${ORIGIN}/api/v1${path}`, { method: init.method ?? "GET", headers, body });
}

async function login(local: string, mobile = false): Promise<Auth> {
  const response = await signIn.POST(
    request(
      "/auth/sign-in",
      {},
      {
        method: "POST",
        body: { email: seedEmail(local), password: SEED_PASSWORD },
        headers: mobile ? { "x-client-platform": "mobile" } : {},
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

async function errorOf(response: Response) {
  return ((await response.json()) as { error: { code: string; details?: { reason?: string } } })
    .error;
}

let classId: string;
let meera: Auth;
let ananya: Auth;
let vikram: Auth;
let sneha: Auth;
let kavyaMobile: Auth;

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await runMigrations(getDatabaseHandle());
  await seedDevelopmentData(getCore().db);
  const db = getCore().db;
  const [batch] = await db.select().from(batches).where(eq(batches.slug, "morning-hatha-flow"));
  const [instructor] = await db
    .select()
    .from(users)
    .where(eq(users.email, seedEmail("meera.iyer")));
  const startsAt = new Date(Date.now() + 60 * 60_000);
  const [row] = await db
    .insert(classSessions)
    .values({
      batchId: batch!.id,
      instructorId: instructor!.id,
      title: "Route test class",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 60 * 60_000),
      mode: "interactive",
    })
    .returning({ id: classSessions.id });
  classId = row!.id;
  [meera, ananya, vikram, sneha, kavyaMobile] = await Promise.all([
    login("meera.iyer"),
    login("ananya.rao"),
    login("vikram.shah"),
    login("sneha.patil"),
    login("kavya.nair", true),
  ]);
}, 60_000);

describe("classroom routes", () => {
  it("requires a session", async () => {
    const response = await classJoin.POST(
      request(`/classes/${classId}/join`, {}, { method: "POST" }),
      params({ classId }),
    );
    expect(response.status).toBe(401);
  });

  it("returns the class with the caller's access", async () => {
    const response = await classDetail.GET(
      request(`/classes/${classId}`, ananya),
      params({ classId }),
    );
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as {
      data: { viewer: { role: string; access: { allowed: boolean; reason?: string } } };
    };
    expect(data.viewer.role).toBe("student");
    expect(data.viewer.access).toMatchObject({ allowed: false, reason: "TOO_EARLY" });
    const hidden = await classDetail.GET(
      request(`/classes/${classId}`, sneha),
      params({ classId }),
    );
    expect(hidden.status).toBe(404);
  });

  it("maps join refusals to stable error codes (web cookie and mobile bearer)", async () => {
    const noMembership = await classJoin.POST(
      request(`/classes/${classId}/join`, vikram, { method: "POST" }),
      params({ classId }),
    );
    expect(noMembership.status).toBe(403);
    expect((await errorOf(noMembership)).code).toBe("SUBSCRIPTION_REQUIRED");
    const early = await classJoin.POST(
      request(`/classes/${classId}/join`, kavyaMobile, {
        method: "POST",
        headers: { "x-client-platform": "mobile" },
      }),
      params({ classId }),
    );
    expect(early.status).toBe(422);
    expect((await errorOf(early)).details?.reason).toBe("TOO_EARLY");
  });

  it("blocks cross-site requests and students starting a class", async () => {
    const csrf = await classStart.POST(
      request(`/classes/${classId}/start`, meera, {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
      params({ classId }),
    );
    expect(csrf.status).toBe(403);
    const student = await classStart.POST(
      request(`/classes/${classId}/start`, ananya, { method: "POST" }),
      params({ classId }),
    );
    expect(student.status).toBe(403);
  });

  it("validates host action bodies", async () => {
    const bad = await classParticipant.POST(
      request(`/classes/${classId}/participants/${classId}`, meera, {
        method: "POST",
        body: { action: "promote_to_admin" },
      }),
      params({ classId, userId: classId }),
    );
    expect(bad.status).toBe(400);
    const extra = await classControls.POST(
      request(`/classes/${classId}/controls`, meera, {
        method: "POST",
        body: { action: "lock", locked: true, role: "host" },
      }),
      params({ classId }),
    );
    expect(extra.status).toBe(400);
  });

  it("lists classes across the caller's batches", async () => {
    const response = await classList.GET(request("/classes", meera), params({}));
    expect(response.status).toBe(200);
    const { data } = (await response.json()) as { data: { id: string; role: string }[] };
    expect(data.find((c) => c.id === classId)?.role).toBe("host");
  });
});

describe("LiveKit webhook", () => {
  async function signed(body: string, secret = SECRET) {
    const token = new AccessToken(KEY, secret);
    token.sha256 = createHash("sha256").update(body).digest("base64");
    return token.toJwt();
  }

  it("accepts a correctly signed delivery once", async () => {
    const body = JSON.stringify({
      id: "EV_route_1",
      event: "room_started",
      room: { name: "unknown-room" },
    });
    const send = async () =>
      livekitWebhook.POST(
        new Request(`${ORIGIN}/api/v1/webhooks/livekit`, {
          method: "POST",
          headers: {
            authorization: await signed(body),
            "content-type": "application/webhook+json",
          },
          body,
        }),
      );
    const first = await send();
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ data: { handled: true } });
    expect(await (await send()).json()).toMatchObject({ data: { handled: false } });
  });

  it("rejects missing, forged and tampered signatures", async () => {
    const body = JSON.stringify({ id: "EV_route_2", event: "room_finished", room: { name: "x" } });
    const deliver = (authorization: string | null, payload = body) =>
      livekitWebhook.POST(
        new Request(`${ORIGIN}/api/v1/webhooks/livekit`, {
          method: "POST",
          headers: authorization ? { authorization } : {},
          body: payload,
        }),
      );
    expect((await deliver(null)).status).toBe(401);
    expect((await deliver(await signed(body, "a-different-secret-that-is-long"))).status).toBe(401);
    expect(
      (await deliver(await signed(body), body.replace("room_finished", "room_started"))).status,
    ).toBe(401);
  });
});

describe("close-classes cron", () => {
  it("is hidden without the cron secret", async () => {
    const response = await closeClasses.GET(
      new Request(`${ORIGIN}/api/v1/internal/cron/close-classes`),
    );
    expect(response.status).toBe(404);
  });
});
