/**
 * Maps incoming links to app routes. Links arrive from three places:
 *  - universal links / app links: the web app's own URLs (https://<site>/student/…);
 *  - the app's custom scheme (yogaclassroom://classes/…);
 *  - push notifications, whose `path` the server builds from validated ids (core
 *    notifications/paths.ts).
 *
 * Only known shapes map to a screen; anything else opens Home. Ids must look like UUIDs, so a
 * crafted link can never reach an arbitrary route. Nothing here grants access: every screen asks
 * the server, which decides what the viewer may see.
 */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TOKEN = /^[A-Za-z0-9._~-]{1,512}$/;
export const HOME_PATH = "/home";

/** Web path → app path. Order matters: first match wins. */
const WEB_ROUTES: [RegExp, (id?: string) => string][] = [
  [new RegExp(`^/student/classes/(${UUID})(?:/live)?$`, "i"), (id) => `/classes/${id}`],
  [/^\/student\/classes$/, () => "/classes"],
  [new RegExp(`^/student/batches/(${UUID})$`, "i"), (id) => `/batches/${id}`],
  [/^\/student\/(?:batches|materials)$/, () => "/batches"],
  [new RegExp(`^/student/messages/(${UUID})$`, "i"), (id) => `/groups/${id}`],
  [/^\/student\/messages$/, () => "/groups"],
  [new RegExp(`^/student/payments/(${UUID})$`, "i"), (id) => `/membership/${id}`],
  [/^\/student\/payments$/, () => "/membership"],
  [/^\/student\/plans(?:\/add-ons)?$/, () => "/membership/plans"],
  [/^\/student\/attendance$/, () => "/attendance"],
  [/^\/student\/profile$/, () => "/profile"],
  [/^\/student$/, () => HOME_PATH],
];

/** App paths a link or notification may open as-is. */
const APP_ROUTES: RegExp[] = [
  /^\/(?:home|classes|groups|batches|membership|membership\/plans|attendance|profile|notifications)$/,
  new RegExp(`^/(?:classes|groups|batches|membership)/${UUID}$`, "i"),
];

/** Screens reached by a one-time token from an email link. */
const TOKEN_ROUTES = new Set(["/verify-email", "/reset-password"]);

function split(input: string): { path: string; params: URLSearchParams } | null {
  const raw = input.trim();
  if (!raw) return null;
  // Full URL (https://site/… or scheme://host/…): for a custom scheme the "host" is the first
  // path segment (yogaclassroom://classes/123), so fold it back into the path.
  const scheme = /^([a-z][a-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)(\?[^#]*)?/i.exec(raw);
  if (scheme) {
    const [, protocol = "", host = "", rest = "", query = ""] = scheme;
    const web = protocol.toLowerCase() === "https" || protocol.toLowerCase() === "http";
    const path = web ? rest || "/" : `/${host}${rest}`;
    return { path: normalise(path), params: new URLSearchParams(query) };
  }
  const [path = "", query = ""] = raw.split("?", 2);
  return { path: normalise(path.split("#", 1)[0] ?? ""), params: new URLSearchParams(query) };
}

function normalise(path: string): string {
  const withSlash = path.startsWith("/") ? path : `/${path}`;
  const collapsed = withSlash.replace(/\/{2,}/g, "/");
  return collapsed.length > 1 ? collapsed.replace(/\/$/, "") : collapsed;
}

/**
 * The app route for an incoming link, or Home for anything unknown. Email links keep only their
 * `token` parameter, plus `invite=1` on a teacher invite (it only changes the reset screen's copy).
 */
export function resolveIncomingLink(input: string): string {
  const parts = split(input);
  if (!parts) return HOME_PATH;
  const { path, params } = parts;

  if (TOKEN_ROUTES.has(path)) {
    const token = params.get("token");
    if (!token || !TOKEN.test(token)) return path;
    const invite = path === "/reset-password" && params.get("invite") === "1" ? "&invite=1" : "";
    return `${path}?token=${encodeURIComponent(token)}${invite}`;
  }
  for (const [pattern, to] of WEB_ROUTES) {
    const match = pattern.exec(path);
    if (match) return to(match[1]?.toLowerCase());
  }
  if (path === "/") return "/";
  if (APP_ROUTES.some((pattern) => pattern.test(path))) return path;
  return HOME_PATH;
}

/**
 * The route for a push notification's `path`, or null when it isn't one the app knows (the
 * notification then just opens the app).
 */
export function notificationRoute(path: unknown): string | null {
  if (typeof path !== "string" || !path.startsWith("/")) return null;
  const parts = split(path);
  if (!parts) return null;
  return APP_ROUTES.some((pattern) => pattern.test(parts.path)) ? parts.path : null;
}
