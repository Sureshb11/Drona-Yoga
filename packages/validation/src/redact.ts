/**
 * Redaction for error reports (Sentry `beforeSend` / `beforeBreadcrumb`) on web and mobile:
 * removes what can sit in URLs and request data: email-verification and password-reset tokens,
 * Razorpay signatures, auth headers, cookies, bodies. Pure and platform-agnostic.
 */

const SENSITIVE_PARAMS =
  /^(token|code|signature|razorpay_signature|razorpay_payment_id|key|secret)$/i;
const SENSITIVE_HEADERS = new Set(["authorization", "cookie", "set-cookie", "x-cron-secret"]);

/** The URL with sensitive query values replaced by "[Filtered]". Unparseable input is kept as is. */
export function scrubUrl(url: string): string {
  const queryAt = url.indexOf("?");
  if (queryAt < 0) return url;
  const hashAt = url.indexOf("#", queryAt);
  const query = url.slice(queryAt + 1, hashAt < 0 ? undefined : hashAt);
  const scrubbed = query
    .split("&")
    .map((pair) => {
      const [name = ""] = pair.split("=", 1);
      return SENSITIVE_PARAMS.test(decodeURIComponent(name)) ? `${name}=[Filtered]` : pair;
    })
    .join("&");
  return `${url.slice(0, queryAt)}?${scrubbed}${hashAt < 0 ? "" : url.slice(hashAt)}`;
}

interface ScrubbableRequest {
  url?: string;
  query_string?: unknown;
  data?: unknown;
  cookies?: unknown;
  headers?: Record<string, string>;
}

interface ScrubbableBreadcrumb {
  data?: Record<string, unknown>;
}

interface ScrubbableEvent {
  request?: ScrubbableRequest;
  breadcrumbs?: ScrubbableBreadcrumb[];
}

export function scrubBreadcrumb<T extends ScrubbableBreadcrumb>(breadcrumb: T): T {
  const data = breadcrumb.data;
  if (!data) return breadcrumb;
  for (const field of ["url", "from", "to"]) {
    const value = data[field];
    if (typeof value === "string") data[field] = scrubUrl(value);
  }
  return breadcrumb;
}

export function scrubEvent<T extends ScrubbableEvent>(event: T): T {
  const request = event.request;
  if (request) {
    if (request.url) request.url = scrubUrl(request.url);
    delete request.query_string;
    delete request.data;
    delete request.cookies;
    if (request.headers) {
      for (const name of Object.keys(request.headers)) {
        if (SENSITIVE_HEADERS.has(name.toLowerCase())) delete request.headers[name];
      }
    }
  }
  event.breadcrumbs?.forEach(scrubBreadcrumb);
  return event;
}
