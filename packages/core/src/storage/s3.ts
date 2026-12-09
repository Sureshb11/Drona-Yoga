import { createHash, createHmac } from "node:crypto";
import { assertSafeKey, type StorageProvider } from "./provider";

/**
 * Private attachment storage on an S3-compatible bucket: Cloudflare R2 in production
 * (DECISIONS.md D-03). Objects are only ever read back through the API, which checks access
 * first, so the bucket stays private: no public URLs, no presigned links.
 */
export interface S3StorageConfig {
  /** Account endpoint without the bucket, e.g. https://<account-id>.r2.cloudflarestorage.com */
  endpoint: string;
  bucket: string;
  /** "auto" for R2. */
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface SignInput {
  method: string;
  url: URL;
  /** Headers to send and sign, besides host, x-amz-date and x-amz-content-sha256. */
  headers?: Record<string, string>;
  payloadHash: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  now: Date;
}

const sha256Hex = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
const hmac = (key: string | Buffer, data: string) =>
  createHmac("sha256", key).update(data, "utf8").digest();

/** RFC 3986 encoding per path segment, as SigV4 requires ("/" kept between segments). */
function canonicalPath(pathname: string): string {
  return pathname
    .split("/")
    .map((segment) =>
      encodeURIComponent(decodeURIComponent(segment)).replace(
        /[!'()*]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join("/");
}

/**
 * AWS Signature Version 4 for S3. Returns every header to send, Authorization included.
 * Exported for its test against AWS's published example.
 */
export function signS3Request(input: SignInput): Record<string, string> {
  const amzDate = input.now
    .toISOString()
    .replace(/[-:]/g, "")
    .replace(/\.\d{3}/, "");
  const dateStamp = amzDate.slice(0, 8);
  const headers: Record<string, string> = {
    host: input.url.host,
    "x-amz-content-sha256": input.payloadHash,
    "x-amz-date": amzDate,
  };
  for (const [name, value] of Object.entries(input.headers ?? {})) {
    headers[name.toLowerCase()] = value.trim();
  }
  const names = Object.keys(headers).sort();
  const signedHeaders = names.join(";");
  const query = [...input.url.searchParams.entries()]
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .sort()
    .join("&");
  const canonicalRequest = [
    input.method,
    canonicalPath(input.url.pathname),
    query,
    names.map((n) => `${n}:${headers[n]}\n`).join(""),
    signedHeaders,
    input.payloadHash,
  ].join("\n");
  const scope = `${dateStamp}/${input.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(
    hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, dateStamp), input.region), "s3"),
    "aws4_request",
  );
  const signature = createHmac("sha256", signingKey).update(stringToSign, "utf8").digest("hex");
  const { host: _host, ...sendHeaders } = headers;
  return {
    ...sendHeaders,
    authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function createS3StorageProvider(
  config: S3StorageConfig,
  options: { fetch?: typeof fetch; now?: () => Date; timeoutMs?: number } = {},
): StorageProvider {
  const fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? 15_000;
  const base = config.endpoint.replace(/\/+$/, "");
  // Path-style URLs (R2 supports them), so the bucket name never has to be a DNS label.
  const urlFor = (key: string) => {
    assertSafeKey(key);
    return new URL(`${base}/${encodeURIComponent(config.bucket)}/${key}`);
  };
  const sign = (method: string, url: URL, payloadHash: string, headers?: Record<string, string>) =>
    signS3Request({
      method,
      url,
      headers,
      payloadHash,
      region: config.region,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      now: now(),
    });

  return {
    name: "s3",
    async put(key, data, contentType) {
      const url = urlFor(key);
      // If-None-Match: keys are never reused, so an existing object means a bug: refuse to overwrite.
      const headers = sign("PUT", url, sha256Hex(data), {
        "content-type": contentType,
        "if-none-match": "*",
      });
      const response = await fetchImpl(url, {
        method: "PUT",
        headers,
        // A copy on a plain ArrayBuffer: fetch's body type doesn't take a shared buffer.
        body: data.slice(),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`Storage upload failed (HTTP ${response.status}).`);
    },
    async get(key) {
      const url = urlFor(key);
      const response = await fetchImpl(url, {
        method: "GET",
        headers: sign("GET", url, sha256Hex("")),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.status === 404) return null;
      if (!response.ok) throw new Error(`Storage download failed (HTTP ${response.status}).`);
      return new Uint8Array(await response.arrayBuffer());
    },
  };
}
