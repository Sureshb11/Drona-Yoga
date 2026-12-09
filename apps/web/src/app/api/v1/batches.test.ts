import { SEED_PASSWORD, seedDevelopmentData, seedEmail } from "@repo/core";
import { batches, runMigrations } from "@repo/db";
import { eq } from "drizzle-orm";
import type * as NextServer from "next/server";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { getCore, getDatabaseHandle } from "@/server/core";
import * as attachment from "./attachments/[attachmentId]/route";
import * as batchAttachments from "./batches/[batchId]/attachments/route";
import * as batchGroup from "./batches/[batchId]/group/route";
import * as batchMembers from "./batches/[batchId]/members/route";
import * as batchMessages from "./batches/[batchId]/messages/route";
import * as messageUpdates from "./batches/[batchId]/messages/updates/route";
import * as batch from "./batches/[batchId]/route";
import * as batchStudents from "./batches/[batchId]/students/route";
import * as batchList from "./batches/route";
import * as groups from "./groups/route";
import * as cron from "./internal/cron/generate-sessions/route";
import * as signIn from "./auth/sign-in/route";

// `connection()` needs Next's request scope; outside the server it only has to resolve.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof NextServer>()),
  connection: async () => undefined,
}));

// HTTP-level checks of the batch and group routes with several seeded accounts:
// cookies for the web app, bearer tokens for the mobile app.
const ORIGIN = "http://localhost:3000";
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
let ip = 0;

type Auth = { cookie?: string; token?: string };
const params = <T extends object>(value: T) => ({ params: Promise.resolve(value) });

function request(
  path: string,
  auth: Auth,
  init: { method?: string; body?: BodyInit | object; headers?: Record<string, string> } = {},
) {
  const headers = new Headers({ "x-forwarded-for": `203.0.113.${++ip % 250}`, ...init.headers });
  if (auth.cookie) headers.set("cookie", auth.cookie);
  if (auth.token) headers.set("authorization", `Bearer ${auth.token}`);
  if (init.method && init.method !== "GET" && !headers.has("origin")) headers.set("origin", ORIGIN);
  let body: BodyInit | undefined;
  if (init.body instanceof Uint8Array) body = new Uint8Array(init.body);
  else if (typeof init.body === "string") body = init.body;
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

/** A multipart upload with an explicit Content-Length, as browsers and React Native send it. */
async function multipart(bytes: Uint8Array, name: string, type: string) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type }), name);
  const encoded = new Response(form);
  const body = new Uint8Array(await encoded.arrayBuffer());
  return {
    body,
    headers: {
      "content-type": encoded.headers.get("content-type")!,
      "content-length": String(body.byteLength),
    },
  };
}

let morning: string;
let admin: Auth;
let meera: Auth;
let arjun: Auth;
let ananya: Auth;
let kavyaMobile: Auth;
let vikram: Auth;
let sneha: Auth;

beforeAll(async () => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
  await runMigrations(getDatabaseHandle());
  await seedDevelopmentData(getCore().db);
  const [row] = await getCore()
    .db.select({ id: batches.id })
    .from(batches)
    .where(eq(batches.slug, "morning-hatha-flow"));
  morning = row!.id;
  [admin, meera, arjun, ananya, kavyaMobile, vikram, sneha] = await Promise.all([
    login("admin"),
    login("meera.iyer"),
    login("arjun.menon"),
    login("ananya.rao"),
    login("kavya.nair", true),
    login("vikram.shah"),
    login("sneha.patil"),
  ]);
}, 60_000);

describe("batch management routes", () => {
  it("lets admins create batches and blocks everyone else", async () => {
    const body = { name: "Weekend Restorative", capacity: 12, status: "active" };
    const denied = await batchList.POST(
      request("/batches", meera, { method: "POST", body }),
      params({}),
    );
    expect(denied.status).toBe(403);
    const created = await batchList.POST(
      request("/batches", admin, { method: "POST", body }),
      params({}),
    );
    expect(created.status).toBe(201);
    const { data } = (await created.json()) as { data: { id: string; slug: string } };
    expect(data.slug).toBe("weekend-restorative");
    // An instructor who isn't assigned can't see it.
    const hidden = await batch.GET(
      request(`/batches/${data.id}`, meera),
      params({ batchId: data.id }),
    );
    expect(hidden.status).toBe(404);
  });

  it("scopes the batch list to the caller", async () => {
    const list = async (auth: Auth) => {
      const response = await batchList.GET(request("/batches", auth), params({}));
      expect(response.status).toBe(200);
      return ((await response.json()) as { data: { name: string }[] }).data.map((b) => b.name);
    };
    expect(await list(meera)).toEqual(["Morning Hatha Flow"]);
    expect(await list(arjun)).toEqual(["Evening Vinyasa"]);
    expect((await list(sneha)).sort()).toEqual(["Evening Vinyasa"]);
  });

  it("shows emails in the member list to staff only", async () => {
    const staff = await batchMembers.GET(
      request(`/batches/${morning}/members`, meera),
      params({ batchId: morning }),
    );
    const student = await batchMembers.GET(
      request(`/batches/${morning}/members`, ananya),
      params({ batchId: morning }),
    );
    type Member = { email?: string | null };
    const staffMembers = ((await staff.json()) as { data: Member[] }).data;
    const studentMembers = ((await student.json()) as { data: Member[] }).data;
    expect(staffMembers.some((m) => m.email)).toBe(true);
    expect(studentMembers.every((m) => !m.email)).toBe(true);
  });

  it("validates enrollment input and refuses students enrolling others", async () => {
    const invalid = await batchStudents.POST(
      request(`/batches/${morning}/students`, meera, { method: "POST", body: { studentId: "x" } }),
      params({ batchId: morning }),
    );
    expect(invalid.status).toBe(400);
    const members = await batchMembers.GET(
      request(`/batches/${morning}/members`, meera),
      params({ batchId: morning }),
    );
    const someone = ((await members.json()) as { data: { userId: string }[] }).data[0]!;
    const forbidden = await batchStudents.POST(
      request(`/batches/${morning}/students`, ananya, {
        method: "POST",
        body: { studentId: someone.userId },
      }),
      params({ batchId: morning }),
    );
    expect(forbidden.status).toBe(403);
  });
});

describe("group routes", () => {
  it("lets subscribed members chat over cookies and bearer tokens", async () => {
    const sent = await batchMessages.POST(
      request(`/batches/${morning}/messages`, ananya, {
        method: "POST",
        body: { body: "Namaste everyone!" },
      }),
      params({ batchId: morning }),
    );
    expect(sent.status).toBe(201);
    const message = ((await sent.json()) as { data: { id: string } }).data;

    const history = await batchMessages.GET(
      request(`/batches/${morning}/messages?limit=5`, kavyaMobile),
      params({ batchId: morning }),
    );
    expect(history.status).toBe(200);
    const page = (await history.json()) as {
      data: { id: string }[];
      page: { nextCursor: unknown };
    };
    expect(page.data[0]!.id).toBe(message.id);
    expect(page.page).toHaveProperty("nextCursor");

    const list = await groups.GET(request("/groups", kavyaMobile), params({}));
    const summaries = ((await list.json()) as { data: { batchId: string; unreadCount: number }[] })
      .data;
    expect(summaries.find((g) => g.batchId === morning)!.unreadCount).toBeGreaterThan(0);
  });

  it("returns 403 SUBSCRIPTION_REQUIRED to unsubscribed students and 404 to outsiders", async () => {
    const locked = await batchGroup.GET(
      request(`/batches/${morning}/group`, vikram),
      params({ batchId: morning }),
    );
    expect(locked.status).toBe(403);
    expect(((await locked.json()) as { error: { code: string } }).error.code).toBe(
      "SUBSCRIPTION_REQUIRED",
    );
    for (const auth of [sneha, arjun]) {
      const hidden = await batchMessages.GET(
        request(`/batches/${morning}/messages`, auth),
        params({ batchId: morning }),
      );
      expect(hidden.status).toBe(404);
    }
  });

  it("blocks cross-site posts made with a session cookie", async () => {
    const response = await batchMessages.POST(
      request(`/batches/${morning}/messages`, ananya, {
        method: "POST",
        body: { body: "forged" },
        headers: { origin: "https://evil.example" },
      }),
      params({ batchId: morning }),
    );
    expect(response.status).toBe(403);
  });

  it("delivers new messages through the long-poll feed", async () => {
    const detail = await batchGroup.GET(
      request(`/batches/${morning}/group`, kavyaMobile),
      params({ batchId: morning }),
    );
    const { serverTime } = ((await detail.json()) as { data: { serverTime: string } }).data;
    const query = `since=${encodeURIComponent(serverTime)}&wait=true`;
    const waiting = messageUpdates.GET(
      request(`/batches/${morning}/messages/updates?${query}`, kavyaMobile),
      params({ batchId: morning }),
    );
    await new Promise((resolve) => setTimeout(resolve, 300));
    await batchMessages.POST(
      request(`/batches/${morning}/messages`, meera, {
        method: "POST",
        body: { body: "Mats out, class starts soon." },
      }),
      params({ batchId: morning }),
    );
    const response = await waiting;
    expect(response.status).toBe(200);
    const updates = (await response.json()) as {
      data: { messages: { body: string | null }[]; serverTime: string };
    };
    expect(updates.data.messages.map((m) => m.body)).toContain("Mats out, class starts soon.");
    expect(updates.data.serverTime > serverTime).toBe(true);
  });

  it("uploads attachments as multipart and serves them only to members", async () => {
    const upload = await multipart(PNG, "pose.png", "image/png");
    const uploaded = await batchAttachments.POST(
      request(`/batches/${morning}/attachments`, ananya, {
        method: "POST",
        body: upload.body,
        headers: upload.headers,
      }),
      params({ batchId: morning }),
    );
    expect(uploaded.status).toBe(201);
    const file = ((await uploaded.json()) as { data: { id: string; url: string } }).data;
    expect(file.url).toBe(`/api/v1/attachments/${file.id}`);

    await batchMessages.POST(
      request(`/batches/${morning}/messages`, ananya, {
        method: "POST",
        body: { attachmentIds: [file.id] },
      }),
      params({ batchId: morning }),
    );

    const served = await attachment.GET(
      request(`/attachments/${file.id}`, kavyaMobile),
      params({ attachmentId: file.id }),
    );
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toBe("image/png");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
    expect(served.headers.get("content-disposition")).toMatch(/^inline; filename="pose.png"/);
    expect(served.headers.get("cache-control")).toMatch(/^private/);
    expect(new Uint8Array(await served.arrayBuffer())).toEqual(PNG);

    const outsider = await attachment.GET(
      request(`/attachments/${file.id}`, sneha),
      params({ attachmentId: file.id }),
    );
    expect(outsider.status).toBe(404);
    const signedOut = await attachment.GET(
      request(`/attachments/${file.id}`, {}),
      params({ attachmentId: file.id }),
    );
    expect(signedOut.status).toBe(401);
  });

  it("rejects uploads that aren't multipart, are too large or have the wrong type", async () => {
    const json = await batchAttachments.POST(
      request(`/batches/${morning}/attachments`, ananya, { method: "POST", body: { file: "x" } }),
      params({ batchId: morning }),
    );
    expect(json.status).toBe(400);

    const big = await batchAttachments.POST(
      request(`/batches/${morning}/attachments`, ananya, {
        method: "POST",
        body: "x",
        headers: { "content-type": "multipart/form-data; boundary=x", "content-length": "9000000" },
      }),
      params({ batchId: morning }),
    );
    expect(big.status).toBe(400);

    const fake = await multipart(
      new TextEncoder().encode("<script>"),
      "notes.pdf",
      "application/pdf",
    );
    const disguised = await batchAttachments.POST(
      request(`/batches/${morning}/attachments`, ananya, {
        method: "POST",
        body: fake.body,
        headers: fake.headers,
      }),
      params({ batchId: morning }),
    );
    expect(disguised.status).toBe(400);
  });
});

describe("internal cron", () => {
  it("is switched off without CRON_SECRET", async () => {
    const response = await cron.POST(
      request(
        "/internal/cron/generate-sessions",
        {},
        { method: "POST", headers: { authorization: "Bearer guess" } },
      ),
    );
    expect(response.status).toBe(404);
  });
});
