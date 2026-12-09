import * as Sentry from "@sentry/nextjs";
import { clientEnv } from "@/env/client";
import { PRIVATE_DATA_COLLECTION, scrubBreadcrumb, scrubEvent } from "@/lib/monitoring-scrub";

// Browser error reporting (DECISIONS.md D-50). Off without a DSN. No session replay: classroom
// video, chat and payment screens must never be recorded.
const dsn = clientEnv.NEXT_PUBLIC_SENTRY_DSN;
const environment = clientEnv.NEXT_PUBLIC_VERCEL_ENV ?? "development";
Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment,
  dataCollection: PRIVATE_DATA_COLLECTION,
  tracesSampleRate: environment === "production" ? 0.1 : 1,
  beforeSend: (event) => scrubEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
