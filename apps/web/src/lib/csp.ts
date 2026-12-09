/**
 * Content-Security-Policy (DECISIONS.md D-51). No nonces: they need every page rendered per
 * request, which Cache Components and partial prerendering rule out (Next.js CSP guide), so
 * inline scripts are allowed and the policy restricts origins instead.
 *
 * Two headers:
 * - `enforced`: rules that can't break a third party (plugins, <base>, framing, form targets).
 * - `reportOnly`: the full origin allow-list, reported to Sentry. Enforce it once production
 *   traffic (live classes and Razorpay Checkout) shows no violations.
 */

export interface CspInput {
  dev: boolean;
  /** wss://<project>.livekit.cloud */
  liveKitUrl?: string;
  sentryDsn?: string;
  /** An absolute brand logo URL, if the logo is hosted elsewhere. */
  logoUrl?: string;
}

const RAZORPAY_SCRIPT = "https://checkout.razorpay.com";
const RAZORPAY_FRAMES = ["https://api.razorpay.com", "https://checkout.razorpay.com"];
const RAZORPAY_CONNECT = ["https://api.razorpay.com", "https://lumberjack.razorpay.com"];

function origin(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

/** LiveKit signals over wss:// and calls the same host over https:// (region and ICE lookups). */
function liveKitOrigins(url: string | undefined): string[] {
  const host = origin(url?.replace(/^ws/, "http"));
  if (!host) return [];
  return [host.replace(/^http/, "ws"), host];
}

/** Sentry's CSP report endpoint for a DSN (https://<key>@<host>/<project>), or null. */
export function sentryReportUri(dsn: string | undefined, environment: string): string | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const project = url.pathname.replace(/^\/+/, "");
    if (!url.username || !/^\d+$/.test(project)) return null;
    return `${url.origin}/api/${project}/security/?sentry_key=${url.username}&sentry_environment=${encodeURIComponent(environment)}`;
  } catch {
    return null;
  }
}

const join = (directives: Record<string, (string | null | false | undefined)[]>) =>
  Object.entries(directives)
    .map(([name, values]) => [name, ...values.filter(Boolean)].join(" "))
    .join("; ");

export function buildCsp(input: CspInput): { enforced: string; reportOnly: string } {
  const sentryOrigin = origin(input.sentryDsn);
  const reportUri = sentryReportUri(input.sentryDsn, input.dev ? "development" : "production");

  const enforced = join({
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    ...(input.dev ? {} : { "upgrade-insecure-requests": [] }),
  });

  const reportOnly = join({
    "default-src": ["'self'"],
    "script-src": ["'self'", "'unsafe-inline'", input.dev && "'unsafe-eval'", RAZORPAY_SCRIPT],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": ["'self'", "data:", "blob:", origin(input.logoUrl)],
    "font-src": ["'self'", "data:"],
    "media-src": ["'self'", "blob:"],
    "connect-src": [
      "'self'",
      input.dev && "ws://localhost:*",
      ...liveKitOrigins(input.liveKitUrl),
      ...RAZORPAY_CONNECT,
      sentryOrigin,
    ],
    "frame-src": RAZORPAY_FRAMES,
    "worker-src": ["'self'", "blob:"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "frame-ancestors": ["'none'"],
    "form-action": ["'self'"],
    ...(reportUri ? { "report-uri": [reportUri] } : {}),
  });

  return { enforced, reportOnly };
}
