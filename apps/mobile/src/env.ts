import { createEnv, hexColorSchema } from "@repo/validation";
import { z } from "zod";

/**
 * Public environment variables for the Expo app. Expo inlines EXPO_PUBLIC_* values into the
 * bundle, and only when referenced literally, so each one is listed explicitly.
 * Anything here ships inside the app binary: never put a secret here.
 */
export const env = createEnv({
  clientPrefix: "EXPO_PUBLIC_",
  isServer: false,
  client: {
    /**
     * Origin of the web app that serves /api/v1. Android emulators reach the host machine at
     * http://10.0.2.2:3000; physical devices need the computer's LAN IP.
     */
    EXPO_PUBLIC_API_URL: z.url().default("http://localhost:3000"),
    EXPO_PUBLIC_BRAND_NAME: z.string().trim().max(60).optional(),
    EXPO_PUBLIC_BRAND_LOGO: z.string().trim().optional(),
    EXPO_PUBLIC_BRAND_PRIMARY_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_SECONDARY_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_ACCENT_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_BACKGROUND_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_TEXT_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_MUTED_TEXT_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_SUCCESS_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_DANGER_COLOR: hexColorSchema.optional(),
    EXPO_PUBLIC_BRAND_TAGLINE: z.string().trim().max(120).optional(),
    EXPO_PUBLIC_SUPPORT_EMAIL: z.email().optional(),
    /**
     * In-app plan purchase with Razorpay Checkout (D-10). "off" builds a binary without the
     * purchase screens, for a store review that requires it; membership stays visible.
     */
    EXPO_PUBLIC_IN_APP_CHECKOUT: z.enum(["on", "off"]).default("on"),
    /** Sentry DSN for crash and error reports (D-50). Public by design; reporting is off without it. */
    EXPO_PUBLIC_SENTRY_DSN: z.url({ protocol: /^https$/ }).optional(),
    /** Sentry environment name, e.g. production. */
    EXPO_PUBLIC_APP_ENV: z.enum(["development", "preview", "production"]).default("development"),
  },
  runtimeEnv: {
    EXPO_PUBLIC_API_URL: process.env.EXPO_PUBLIC_API_URL,
    EXPO_PUBLIC_BRAND_NAME: process.env.EXPO_PUBLIC_BRAND_NAME,
    EXPO_PUBLIC_BRAND_LOGO: process.env.EXPO_PUBLIC_BRAND_LOGO,
    EXPO_PUBLIC_BRAND_PRIMARY_COLOR: process.env.EXPO_PUBLIC_BRAND_PRIMARY_COLOR,
    EXPO_PUBLIC_BRAND_SECONDARY_COLOR: process.env.EXPO_PUBLIC_BRAND_SECONDARY_COLOR,
    EXPO_PUBLIC_BRAND_ACCENT_COLOR: process.env.EXPO_PUBLIC_BRAND_ACCENT_COLOR,
    EXPO_PUBLIC_BRAND_BACKGROUND_COLOR: process.env.EXPO_PUBLIC_BRAND_BACKGROUND_COLOR,
    EXPO_PUBLIC_BRAND_TEXT_COLOR: process.env.EXPO_PUBLIC_BRAND_TEXT_COLOR,
    EXPO_PUBLIC_BRAND_MUTED_TEXT_COLOR: process.env.EXPO_PUBLIC_BRAND_MUTED_TEXT_COLOR,
    EXPO_PUBLIC_BRAND_SUCCESS_COLOR: process.env.EXPO_PUBLIC_BRAND_SUCCESS_COLOR,
    EXPO_PUBLIC_BRAND_DANGER_COLOR: process.env.EXPO_PUBLIC_BRAND_DANGER_COLOR,
    EXPO_PUBLIC_BRAND_TAGLINE: process.env.EXPO_PUBLIC_BRAND_TAGLINE,
    EXPO_PUBLIC_SUPPORT_EMAIL: process.env.EXPO_PUBLIC_SUPPORT_EMAIL,
    EXPO_PUBLIC_IN_APP_CHECKOUT: process.env.EXPO_PUBLIC_IN_APP_CHECKOUT,
    EXPO_PUBLIC_SENTRY_DSN: process.env.EXPO_PUBLIC_SENTRY_DSN,
    EXPO_PUBLIC_APP_ENV: process.env.EXPO_PUBLIC_APP_ENV,
  },
});
