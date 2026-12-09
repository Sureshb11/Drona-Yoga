import { describe, expect, it } from "vitest";
import { buildCsp, sentryReportUri } from "./csp";

const directive = (policy: string, name: string) =>
  policy
    .split("; ")
    .find((d) => d.startsWith(`${name} `) || d === name)
    ?.split(" ")
    .slice(1);

describe("buildCsp", () => {
  const production = buildCsp({
    dev: false,
    liveKitUrl: "wss://yoga-abc.livekit.cloud",
    sentryDsn: "https://publickey@o123.ingest.us.sentry.io/456",
    logoUrl: "https://cdn.example.com/logo.svg",
  });

  it("enforces only rules that can't break a third party", () => {
    expect(production.enforced).toBe(
      "object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests",
    );
  });

  it("allows LiveKit, Razorpay and Sentry origins in the full policy, and nothing for eval", () => {
    const policy = production.reportOnly;
    expect(directive(policy, "connect-src")).toEqual([
      "'self'",
      "wss://yoga-abc.livekit.cloud",
      "https://yoga-abc.livekit.cloud",
      "https://api.razorpay.com",
      "https://lumberjack.razorpay.com",
      "https://o123.ingest.us.sentry.io",
    ]);
    expect(directive(policy, "script-src")).toEqual([
      "'self'",
      "'unsafe-inline'",
      "https://checkout.razorpay.com",
    ]);
    expect(directive(policy, "frame-src")).toEqual([
      "https://api.razorpay.com",
      "https://checkout.razorpay.com",
    ]);
    expect(directive(policy, "img-src")).toContain("https://cdn.example.com");
    expect(directive(policy, "report-uri")).toEqual([
      "https://o123.ingest.us.sentry.io/api/456/security/?sentry_key=publickey&sentry_environment=production",
    ]);
  });

  it("adds eval and the dev server socket only in development, and drops missing origins", () => {
    const dev = buildCsp({ dev: true });
    expect(directive(dev.reportOnly, "script-src")).toContain("'unsafe-eval'");
    expect(directive(dev.reportOnly, "connect-src")).toEqual([
      "'self'",
      "ws://localhost:*",
      "https://api.razorpay.com",
      "https://lumberjack.razorpay.com",
    ]);
    expect(dev.reportOnly).not.toContain("report-uri");
    expect(dev.enforced).not.toContain("upgrade-insecure-requests");
  });
});

describe("sentryReportUri", () => {
  it("rejects malformed DSNs", () => {
    expect(sentryReportUri(undefined, "production")).toBeNull();
    expect(sentryReportUri("not a url", "production")).toBeNull();
    expect(sentryReportUri("https://o1.ingest.sentry.io/2", "production")).toBeNull();
  });
});
