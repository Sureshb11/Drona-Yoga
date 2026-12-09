import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, createApiClient } from "./index";

/** A fetch that never answers; it rejects only when its signal aborts, like the real one. */
const hangingFetch = vi.fn<typeof fetch>(
  (_url, init) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () =>
        reject(new DOMException("The operation was aborted.", "AbortError")),
      );
    }),
);

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("createApiClient", () => {
  it("calls the versioned health endpoint and validates the response", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, {
        data: { status: "ok", version: "0.0.0", time: "2026-12-08T10:00:00.000Z" },
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.example.com/", fetch: fetchMock });

    const health = await client.health();

    expect(health.status).toBe("ok");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.example.com/api/v1/health");
    expect(init?.credentials).toBe("include");
  });

  it("posts instructor invites and resends to the admin endpoints", async () => {
    const user = {
      id: "6f1c2a43-8a3e-4c39-9b8e-2f4d1c0a9e11",
      name: "New Teacher",
      email: "new.teacher@example.com",
      emailVerified: true,
      role: "instructor",
      status: "active",
      createdAt: "2026-12-09T10:00:00.000Z",
      lastActiveAt: null,
      invitePending: true,
    };
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { data: user }));
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });

    const invited = await client.admin.inviteUser({
      name: user.name,
      email: user.email,
      role: "instructor",
    });
    expect(invited.invitePending).toBe(true);
    const [inviteUrl, inviteInit] = fetchMock.mock.calls[0]!;
    expect(inviteUrl).toBe("https://api.example.com/api/v1/admin/users/invite");
    expect(inviteInit?.method).toBe("POST");
    expect(JSON.parse(String(inviteInit?.body))).toEqual({
      name: user.name,
      email: user.email,
      role: "instructor",
    });

    await client.admin.resendInvite(user.id);
    const [resendUrl, resendInit] = fetchMock.mock.calls[1]!;
    expect(resendUrl).toBe(`https://api.example.com/api/v1/admin/users/${user.id}/invite`);
    expect(resendInit?.method).toBe("POST");
  });

  it("uses same-origin relative URLs when baseUrl is empty", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { data: { status: "ok", version: "1", time: "2026-12-08T10:00:00Z" } }),
    );
    await createApiClient({ baseUrl: "", fetch: fetchMock }).health();
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/v1/health");
  });

  it("encodes query parameters and skips undefined values", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { data: 1 }));
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });
    await client.request("/things", z.object({ data: z.number() }), {
      query: { q: "a b&c", limit: 10, cursor: undefined },
    });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "https://api.example.com/api/v1/things?q=a%20b%26c&limit=10",
    );
  });

  it("sends a bearer token and omits cookies when a token provider is set", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, { data: { status: "ok", version: "1", time: "2026-12-08T10:00:00Z" } }),
    );
    await createApiClient({
      baseUrl: "https://api.example.com",
      fetch: fetchMock,
      getAuthToken: () => "token-123",
    }).health();
    const init = fetchMock.mock.calls[0]![1]!;
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer token-123");
    expect(init.credentials).toBe("omit");
  });

  it("maps error envelopes to ApiError with the server code", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(403, {
        error: { code: "SUBSCRIPTION_REQUIRED", message: "Subscribe first", requestId: "req_1" },
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });
    await expect(client.health()).rejects.toMatchObject({
      name: "ApiError",
      code: "SUBSCRIPTION_REQUIRED",
      status: 403,
      requestId: "req_1",
    });
  });

  it("reports server errors to onError before throwing them", async () => {
    const onError = vi.fn();
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(401, {
        error: { code: "UNAUTHENTICATED", message: "Sign in", requestId: "req_2" },
      }),
    );
    const client = createApiClient({
      baseUrl: "https://api.example.com",
      fetch: fetchMock,
      onError,
    });
    await expect(client.health()).rejects.toBeInstanceOf(ApiError);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: "UNAUTHENTICATED" }));
  });

  it("flags responses that break the contract", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => jsonResponse(200, { data: { status: "?" } }));
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });
    await expect(client.health()).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("wraps network failures", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => {
      throw new TypeError("fetch failed");
    });
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });
    const error = await client.health().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe("NETWORK_ERROR");
  });

  it("sends uploads as multipart without forcing a JSON content type", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(201, {
        data: {
          id: "6f1d7c2e-9a3b-4c5d-8e7f-0a1b2c3d4e5f",
          kind: "image",
          fileName: "pose.png",
          mimeType: "image/png",
          sizeBytes: 12,
          url: "/api/v1/attachments/6f1d7c2e-9a3b-4c5d-8e7f-0a1b2c3d4e5f",
        },
      }),
    );
    const client = createApiClient({ baseUrl: "https://api.example.com", fetch: fetchMock });
    const form = new FormData();
    form.append("file", new Blob(["png"], { type: "image/png" }), "pose.png");
    const file = await client.groups.upload("batch-1", form);
    expect(file.kind).toBe("image");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.example.com/api/v1/batches/batch-1/attachments");
    expect(init?.body).toBe(form);
    expect((init?.headers as Record<string, string>)["content-type"]).toBeUndefined();
  });

  it("asks the realtime feed to wait unless told not to", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      jsonResponse(200, {
        data: { messages: [], announcements: [], serverTime: "2026-12-08T10:00:00.000Z" },
      }),
    );
    const client = createApiClient({ baseUrl: "", fetch: fetchMock });
    await client.groups.updates("b", { since: "2026-12-08T10:00:00.000Z" });
    await client.groups.updates("b", { since: "2026-12-08T10:00:00.000Z", wait: false });
    expect(fetchMock.mock.calls[0]![0]).toBe(
      "/api/v1/batches/b/messages/updates?since=2026-12-08T10%3A00%3A00.000Z&wait=true",
    );
    expect(String(fetchMock.mock.calls[1]![0])).toMatch(/wait=false$/);
  });

  it("resolves API paths against the base URL and exposes auth headers", async () => {
    const client = createApiClient({
      baseUrl: "https://api.example.com/",
      getAuthToken: async () => "token-9",
    });
    expect(client.resolveUrl("/api/v1/attachments/x")).toBe(
      "https://api.example.com/api/v1/attachments/x",
    );
    expect(client.resolveUrl("https://cdn.example.com/a.png")).toBe(
      "https://cdn.example.com/a.png",
    );
    expect(await client.authHeaders()).toEqual({ authorization: "Bearer token-9" });
  });

  describe("time limit", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    it("fails a request that never answers with NETWORK_ERROR instead of waiting forever", async () => {
      const client = createApiClient({ baseUrl: "", fetch: hangingFetch, timeoutMs: 20 });
      const error = await client.auth.session().catch((e: unknown) => e);
      expect(error).toBeInstanceOf(ApiError);
      expect((error as ApiError).code).toBe("NETWORK_ERROR");
      expect((error as ApiError).message).toBe("The server took too long to answer.");
    });

    it("also limits a response body that stalls after the headers", async () => {
      const stalled = vi.fn<typeof fetch>(
        async (_url, init) =>
          new Response(
            new ReadableStream({
              start(controller) {
                init?.signal?.addEventListener("abort", () =>
                  controller.error(new DOMException("aborted", "AbortError")),
                );
              },
            }),
            { status: 200 },
          ),
      );
      const client = createApiClient({ baseUrl: "", fetch: stalled, timeoutMs: 20 });
      const error = await client.auth.session().catch((e: unknown) => e);
      expect((error as ApiError).code).toBe("NETWORK_ERROR");
    });

    it("still honours the caller's own cancel signal", async () => {
      const client = createApiClient({ baseUrl: "", fetch: hangingFetch });
      const controller = new AbortController();
      const pending = client.health(controller.signal).catch((e: unknown) => e);
      controller.abort();
      const error = await pending;
      expect((error as ApiError).code).toBe("NETWORK_ERROR");
      expect((error as ApiError).message).toBe("Could not reach the server.");
    });

    it("gives the group feed's long poll more time than ordinary requests", async () => {
      vi.useFakeTimers();
      const client = createApiClient({ baseUrl: "", fetch: hangingFetch });
      let settled = false;
      const pending = client.groups
        .updates("b1", { since: "2026-12-09T00:00:00.000Z" })
        .catch((e: unknown) => e)
        .finally(() => {
          settled = true;
        });
      await vi.advanceTimersByTimeAsync(30_000);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(11_000);
      expect(((await pending) as ApiError).code).toBe("NETWORK_ERROR");
    });
  });
});
