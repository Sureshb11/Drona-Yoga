import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";
import { buildCsp } from "./src/lib/csp";

const isProduction = process.env.NODE_ENV === "production";

// Content-Security-Policy without nonces (D-51): read at build time, so set these variables in
// the Vercel build environment too. Origins only; no secret ends up in a header.
const csp = buildCsp({
  dev: !isProduction,
  liveKitUrl: process.env.LIVEKIT_URL,
  sentryDsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  logoUrl: process.env.NEXT_PUBLIC_BRAND_LOGO,
});

// Baseline security headers.
const DENY_ALL = "camera=(), microphone=(), display-capture=(), geolocation=(), payment=()";
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: DENY_ALL },
  { key: "Content-Security-Policy", value: csp.enforced },
  { key: "Content-Security-Policy-Report-Only", value: csp.reportOnly },
  ...(isProduction
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
  // Previews and local builds stay out of search engines (the preview is public, D-58).
  ...(process.env.APP_ENV !== "production" && process.env.VERCEL_ENV !== "production"
    ? [{ key: "X-Robots-Tag", value: "noindex, nofollow" }]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  cacheComponents: true,
  // PGlite (local development database) ships WebAssembly; load it from node_modules at runtime.
  serverExternalPackages: ["@electric-sql/pglite"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    // Later entries override the same header key for the paths they match (Next.js docs).
    return [
      { source: "/:path*", headers: securityHeaders },
      // The live classroom needs this page's own camera, microphone and screen sharing.
      ...["/student/classes/:classId/live", "/instructor/classes/:classId/host"].map((source) => ({
        source,
        headers: [
          {
            key: "Permissions-Policy",
            value:
              "camera=(self), microphone=(self), display-capture=(self), geolocation=(), payment=()",
          },
        ],
      })),
      // Razorpay Checkout runs in an iframe from api.razorpay.com and may use the Payment Request API.
      ...["/student/plans", "/student/plans/:path*"].map((source) => ({
        source,
        headers: [
          {
            key: "Permissions-Policy",
            value:
              'camera=(), microphone=(), display-capture=(), geolocation=(), payment=(self "https://api.razorpay.com" "https://checkout.razorpay.com")',
          },
        ],
      })),
    ];
  },
};

// Sentry (D-50): uploads source maps at build when SENTRY_AUTH_TOKEN, SENTRY_ORG and
// SENTRY_PROJECT are set (then deletes them from the build output, so they're never served), and
// does nothing otherwise. No telemetry to Sentry about the build itself.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  silent: !process.env.CI,
  telemetry: false,
  // Smaller browser bundle: no SDK debug logging, and none of Session Replay (never used, D-50).
  // Tracing stays: the server samples API requests.
  bundleSizeOptimizations: {
    excludeDebugStatements: true,
    excludeReplayIframe: true,
    excludeReplayShadowDom: true,
    excludeReplayWorker: true,
  },
});
