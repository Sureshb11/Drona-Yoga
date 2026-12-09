import { createEnv, hexColorSchema } from "@repo/validation";
import { z } from "zod";

/**
 * Public (browser-safe) environment variables. Next.js inlines NEXT_PUBLIC_* values at build
 * time, and only when they are referenced literally, which is why each one is listed below.
 * Never put a secret here.
 */
export const clientEnv = createEnv({
  clientPrefix: "NEXT_PUBLIC_",
  client: {
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
    NEXT_PUBLIC_BRAND_NAME: z.string().trim().max(60).optional(),
    NEXT_PUBLIC_BRAND_LOGO: z.string().trim().optional(),
    NEXT_PUBLIC_BRAND_PRIMARY_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_SECONDARY_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_ACCENT_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_BACKGROUND_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_TEXT_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_MUTED_TEXT_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_SUCCESS_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_DANGER_COLOR: hexColorSchema.optional(),
    NEXT_PUBLIC_BRAND_FONT: z.string().trim().max(200).optional(),
    NEXT_PUBLIC_BRAND_HEADING_FONT: z.string().trim().max(200).optional(),
    NEXT_PUBLIC_BRAND_TAGLINE: z.string().trim().max(120).optional(),
    NEXT_PUBLIC_SUPPORT_EMAIL: z.email().optional(),
    /** Sentry DSN for error reports. Public by design (it only allows sending events). */
    NEXT_PUBLIC_SENTRY_DSN: z.url({ protocol: /^https$/ }).optional(),
    /** Set by Vercel (system environment variable): production, preview or development. */
    NEXT_PUBLIC_VERCEL_ENV: z.enum(["production", "preview", "development"]).optional(),
  },
  runtimeEnv: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_BRAND_NAME: process.env.NEXT_PUBLIC_BRAND_NAME,
    NEXT_PUBLIC_BRAND_LOGO: process.env.NEXT_PUBLIC_BRAND_LOGO,
    NEXT_PUBLIC_BRAND_PRIMARY_COLOR: process.env.NEXT_PUBLIC_BRAND_PRIMARY_COLOR,
    NEXT_PUBLIC_BRAND_SECONDARY_COLOR: process.env.NEXT_PUBLIC_BRAND_SECONDARY_COLOR,
    NEXT_PUBLIC_BRAND_ACCENT_COLOR: process.env.NEXT_PUBLIC_BRAND_ACCENT_COLOR,
    NEXT_PUBLIC_BRAND_BACKGROUND_COLOR: process.env.NEXT_PUBLIC_BRAND_BACKGROUND_COLOR,
    NEXT_PUBLIC_BRAND_TEXT_COLOR: process.env.NEXT_PUBLIC_BRAND_TEXT_COLOR,
    NEXT_PUBLIC_BRAND_MUTED_TEXT_COLOR: process.env.NEXT_PUBLIC_BRAND_MUTED_TEXT_COLOR,
    NEXT_PUBLIC_BRAND_SUCCESS_COLOR: process.env.NEXT_PUBLIC_BRAND_SUCCESS_COLOR,
    NEXT_PUBLIC_BRAND_DANGER_COLOR: process.env.NEXT_PUBLIC_BRAND_DANGER_COLOR,
    NEXT_PUBLIC_BRAND_FONT: process.env.NEXT_PUBLIC_BRAND_FONT,
    NEXT_PUBLIC_BRAND_HEADING_FONT: process.env.NEXT_PUBLIC_BRAND_HEADING_FONT,
    NEXT_PUBLIC_BRAND_TAGLINE: process.env.NEXT_PUBLIC_BRAND_TAGLINE,
    NEXT_PUBLIC_SUPPORT_EMAIL: process.env.NEXT_PUBLIC_SUPPORT_EMAIL,
    NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN,
    NEXT_PUBLIC_VERCEL_ENV: process.env.NEXT_PUBLIC_VERCEL_ENV,
  },
});
