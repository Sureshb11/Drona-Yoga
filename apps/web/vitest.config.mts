import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      // Next.js enforces `server-only` at build time; plain Node tests import the modules directly.
      "server-only": fileURLToPath(new URL("./test/server-only.ts", import.meta.url)),
    },
  },
  test: {
    name: "web",
    environment: "node",
    include: ["src/**/*.test.ts"],
    env: {
      APP_ENV: "development",
      DATABASE_URL: "pglite:memory",
      BETTER_AUTH_SECRET: "web-test-secret-that-is-at-least-32-characters",
      NEXT_PUBLIC_APP_URL: "http://localhost:3000",
      LOCAL_UPLOADS_DIR: join(tmpdir(), `drona-web-test-uploads-${process.pid}`),
      // Test-only LiveKit credentials: signing and webhook verification run locally; nothing
      // in the route tests reaches the (unresolvable) server URL.
      LIVEKIT_URL: "wss://livekit.test.invalid",
      LIVEKIT_API_KEY: "APIwebtest",
      LIVEKIT_API_SECRET: "web-test-livekit-secret-long-enough",
      // Test-only Razorpay credentials: the billing route tests replace fetch for
      // api.razorpay.com, so nothing reaches Razorpay.
      RAZORPAY_KEY_ID: "rzp_test_WebRouteTest01",
      RAZORPAY_KEY_SECRET: "web-test-razorpay-key-secret",
      RAZORPAY_WEBHOOK_SECRET: "web-test-razorpay-webhook-secret",
    },
    testTimeout: 30_000,
  },
});
