import { describe, expect, it } from "vitest";
import { createS3StorageProvider, signS3Request } from "./s3";

const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

describe("signS3Request", () => {
  it("matches AWS's published SigV4 example (GET Object with a Range header)", () => {
    // From the Amazon S3 API reference, "Signature Calculations for the Authorization Header",
    // example GET Object. Published example credentials, not real ones.
    const headers = signS3Request({
      method: "GET",
      url: new URL("https://examplebucket.s3.amazonaws.com/test.txt"),
      headers: { range: "bytes=0-9" },
      payloadHash: EMPTY_SHA256,
      region: "us-east-1",
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      now: new Date("2013-05-24T00:00:00Z"),
    });
    expect(headers.authorization).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41",
    );
    expect(headers["x-amz-date"]).toBe("20130524T000000Z");
    expect(headers).not.toHaveProperty("host");
  });
});

describe("createS3StorageProvider", () => {
  const config = {
    endpoint: "https://account.r2.cloudflarestorage.com/",
    bucket: "attachments",
    region: "auto",
    accessKeyId: "test-key",
    secretAccessKey: "test-secret",
  };

  function fakeFetch(respond: (url: string, init: RequestInit) => Response) {
    const calls: { url: string; init: RequestInit }[] = [];
    const impl = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init: init ?? {} });
      return respond(url, init ?? {});
    }) as typeof fetch;
    return { impl, calls };
  }

  it("uploads with a path-style URL, a signed body hash and no overwrite", async () => {
    const { impl, calls } = fakeFetch(() => new Response(null, { status: 200 }));
    const storage = createS3StorageProvider(config, { fetch: impl });
    await storage.put("batches/b1/f1", new Uint8Array([1, 2, 3]), "image/png");

    const call = calls[0]!;
    expect(call.url).toBe("https://account.r2.cloudflarestorage.com/attachments/batches/b1/f1");
    expect(call.init.method).toBe("PUT");
    const headers = call.init.headers as Record<string, string>;
    expect(headers["content-type"]).toBe("image/png");
    expect(headers["if-none-match"]).toBe("*");
    expect(headers["x-amz-content-sha256"]).toBe(
      "039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81",
    );
    expect(headers.authorization).toMatch(
      /^AWS4-HMAC-SHA256 Credential=test-key\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=content-type;host;if-none-match;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/,
    );
  });

  it("reads bytes back, and answers null for a missing object", async () => {
    const { impl } = fakeFetch((url) =>
      url.endsWith("/missing")
        ? new Response("NoSuchKey", { status: 404 })
        : new Response(new Uint8Array([7, 8]), { status: 200 }),
    );
    const storage = createS3StorageProvider(config, { fetch: impl });
    expect(await storage.get("batches/b1/f1")).toEqual(new Uint8Array([7, 8]));
    expect(await storage.get("batches/b1/missing")).toBeNull();
  });

  it("fails without echoing credentials when the bucket refuses", async () => {
    const { impl } = fakeFetch(() => new Response("AccessDenied", { status: 403 }));
    const storage = createS3StorageProvider(config, { fetch: impl });
    await expect(storage.put("batches/b1/f1", new Uint8Array([1]), "image/png")).rejects.toThrow(
      "Storage upload failed (HTTP 403).",
    );
    await expect(storage.get("batches/b1/f1")).rejects.toThrow(/^Storage download failed/);
  });

  it("refuses unsafe keys before any request", async () => {
    const { impl, calls } = fakeFetch(() => new Response(null, { status: 200 }));
    const storage = createS3StorageProvider(config, { fetch: impl });
    await expect(storage.get("../secrets")).rejects.toThrow("Invalid storage key");
    await expect(storage.put("a//b", new Uint8Array([1]), "image/png")).rejects.toThrow(
      "Invalid storage key",
    );
    expect(calls).toHaveLength(0);
  });
});
