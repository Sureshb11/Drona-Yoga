import * as Sentry from "@sentry/react-native";
import { scrubBreadcrumb, scrubEvent } from "@repo/validation";
import { env } from "@/env";

/**
 * Crash and error reporting (D-50). Off without a DSN and in development builds. Nothing
 * personal: no user details, IPs, screenshots, view hierarchies or session replay (class video,
 * chat and payment screens must never be captured), and tokens are stripped from URLs.
 */
export function initMonitoring(): void {
  const dsn = env.EXPO_PUBLIC_SENTRY_DSN;
  Sentry.init({
    dsn,
    enabled: Boolean(dsn) && !__DEV__,
    environment: env.EXPO_PUBLIC_APP_ENV,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    reportAccessibilityIdentifier: false,
    replaysSessionSampleRate: 0,
    replaysOnErrorSampleRate: 0,
    tracesSampleRate: env.EXPO_PUBLIC_APP_ENV === "production" ? 0.1 : 1,
    beforeSend: (event) => scrubEvent(event),
    beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
  });
}

export const wrapRoot = Sentry.wrap;
