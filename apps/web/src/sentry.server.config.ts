import * as Sentry from "@sentry/nextjs";
import { clientEnv } from "@/env/client";
import { serverEnv } from "@/env/server";
import { PRIVATE_DATA_COLLECTION, scrubBreadcrumb, scrubEvent } from "@/lib/monitoring-scrub";

// Server error reporting (DECISIONS.md D-50). Off without a DSN, so development and tests send
// nothing. No personal data: no cookies, IPs, users, request bodies or tokens in URLs.
const dsn = clientEnv.NEXT_PUBLIC_SENTRY_DSN;
Sentry.init({
  dsn,
  enabled: Boolean(dsn),
  environment: serverEnv.APP_ENV,
  dataCollection: PRIVATE_DATA_COLLECTION,
  tracesSampleRate: serverEnv.APP_ENV === "production" ? 0.1 : 1,
  beforeSend: (event) => scrubEvent(event),
  beforeBreadcrumb: (breadcrumb) => scrubBreadcrumb(breadcrumb),
});
