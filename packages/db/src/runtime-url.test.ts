import { describe, expect, it } from "vitest";
import { toRuntimePooledUrl } from "./runtime-url";

describe("toRuntimePooledUrl", () => {
  it("swaps in the runtime role and the pooled host, keeping the database and options", () => {
    const url = new URL(
      toRuntimePooledUrl(
        "postgresql://neondb_owner:owner-pw@ep-cool-sun-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require",
        "runtime-pw",
      ),
    );
    expect(url.username).toBe("app_runtime");
    expect(url.password).toBe("runtime-pw");
    expect(url.hostname).toBe("ep-cool-sun-123-pooler.ap-southeast-1.aws.neon.tech");
    expect(url.pathname).toBe("/neondb");
    expect(url.searchParams.get("channel_binding")).toBe("require");
    expect(url.searchParams.get("sslmode")).toBe("require");
  });

  it("keeps a host that is already pooled and adds sslmode when missing", () => {
    const url = new URL(
      toRuntimePooledUrl("postgres://o:p@ep-a-1-pooler.ap-southeast-1.aws.neon.tech/db", "x"),
    );
    expect(url.hostname).toBe("ep-a-1-pooler.ap-southeast-1.aws.neon.tech");
    expect(url.searchParams.get("sslmode")).toBe("require");
  });

  it("refuses other URLs", () => {
    expect(() => toRuntimePooledUrl("pglite:.data/dev-db", "x")).toThrow();
    expect(() => toRuntimePooledUrl("https://example.com/db", "x")).toThrow();
  });
});
