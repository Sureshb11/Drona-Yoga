import "server-only";
import { CLIENT_PLATFORM_HEADER, type Permission } from "@repo/contracts";
import {
  AppError,
  isAppError,
  requirePermission,
  type Actor,
  type Core,
  type RequestMeta,
} from "@repo/core";
import { z, type ZodType } from "zod";
import { getCore, trustedOrigins } from "./core";
import { getRequestId, jsonError } from "./http";
import { schedulePushDispatch } from "./push";
import { reportFailure } from "./monitoring";

export interface ApiContext<TBody, TQuery> {
  request: Request;
  requestId: string;
  meta: RequestMeta;
  core: Core;
  /** The signed-in caller, or null for public routes. */
  actor: Actor | null;
  body: TBody;
  query: TQuery;
  /** True when the client asked for bearer-token auth (the mobile app). */
  isMobileClient: boolean;
}

interface RouteConfig<TBody extends ZodType | undefined, TQuery extends ZodType | undefined> {
  body?: TBody;
  query?: TQuery;
  /**
   * "public": no session needed. "session": any signed-in, non-suspended user.
   * A permission list implies "session" and requires every listed permission.
   */
  auth: "public" | "session" | Permission[];
}

type Infer<T> = T extends ZodType ? z.output<T> : undefined;

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * The caller's address for per-IP rate limits. Trusts X-Forwarded-For only because Vercel
 * overwrites it with the real client address (a client-sent value never gets through); behind any
 * other proxy, revisit this. Per-account limits apply as well, so a spoofed address can't unlock
 * unlimited attempts against one account.
 */
function clientIp(request: Request): string | null {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || null;
}

/** Zod issues as `{ "field.path": ["message", …] }` for the error envelope. */
function issueDetails(error: z.ZodError): Record<string, string[]> {
  const details: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "_";
    (details[key] ??= []).push(issue.message);
  }
  return details;
}

/**
 * CSRF defence for cookie-authenticated mutations: the browser's Origin header must be one of
 * ours. Requests with a bearer token aren't exposed to CSRF (browsers never add that header).
 */
function assertSameOrigin(request: Request) {
  if (!MUTATING.has(request.method)) return;
  if (request.headers.get("authorization")?.startsWith("Bearer ")) return;
  const origin = request.headers.get("origin");
  if (origin && trustedOrigins().includes(origin)) return;
  // Native clients without cookies have nothing to forge; anything carrying cookies must match.
  if (!origin && !request.headers.get("cookie")) return;
  throw new AppError("FORBIDDEN", "This request was blocked because it came from another site.");
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.length > 64 * 1024)
    throw new AppError("VALIDATION_FAILED", "The request body is too large.");
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AppError("VALIDATION_FAILED", "The request body must be valid JSON.");
  }
}

function toErrorResponse(error: unknown, requestId: string): Response {
  if (isAppError(error)) {
    const response = jsonError(error.code, error.message, requestId, error.details);
    if (error.retryAfter) response.headers.set("retry-after", String(error.retryAfter));
    return response;
  }
  if (error instanceof z.ZodError) {
    return jsonError(
      "VALIDATION_FAILED",
      "Some fields need attention.",
      requestId,
      issueDetails(error),
    );
  }
  // Unexpected: log server-side with the request id; never send internals to the client.
  reportFailure("api", requestId, error);
  return jsonError(
    "INTERNAL_ERROR",
    "Something went wrong on our side. Please try again.",
    requestId,
  );
}

/**
 * Wraps every /api/v1 route handler: request id, CSRF check, input validation (body and query),
 * session and permission resolution, and one place that turns errors into the contract envelope.
 * Handlers stay thin: parse → authorize → call a core service → serialize.
 */
export function apiRoute<
  TBody extends ZodType | undefined = undefined,
  TQuery extends ZodType | undefined = undefined,
  TParams = unknown,
>(
  config: RouteConfig<TBody, TQuery>,
  handler: (ctx: ApiContext<Infer<TBody>, Infer<TQuery>>, params: TParams) => Promise<Response>,
) {
  return async (request: Request, segment: { params: Promise<TParams> }): Promise<Response> => {
    const requestId = getRequestId(request);
    try {
      assertSameOrigin(request);
      const core = getCore();
      const meta: RequestMeta = {
        requestId,
        ipAddress: clientIp(request),
        userAgent: request.headers.get("user-agent"),
      };
      const query = config.query
        ? config.query.parse(Object.fromEntries(new URL(request.url).searchParams))
        : undefined;
      const body = config.body ? config.body.parse(await readJson(request)) : undefined;

      let actor: Actor | null = null;
      if (config.auth !== "public") {
        actor = await core.authService.resolveActor(request.headers);
        actor =
          config.auth === "session"
            ? requirePermission(actor)
            : requirePermission(actor, ...config.auth);
      }

      const response = await handler(
        {
          request,
          requestId,
          meta,
          core,
          actor,
          body: body as Infer<TBody>,
          query: query as Infer<TQuery>,
          isMobileClient: request.headers.get(CLIENT_PLATFORM_HEADER) === "mobile",
        },
        await segment.params,
      );
      response.headers.set("x-request-id", requestId);
      // A change may have queued notifications (outbox): push them once the response is out.
      if (MUTATING.has(request.method) && response.ok) schedulePushDispatch(core);
      return response;
    } catch (error) {
      return toErrorResponse(error, requestId);
    }
  };
}

/** The signed-in actor in a route declared with `auth: "session"` or permissions. */
export function actorOf(ctx: { actor: Actor | null }): Actor {
  if (!ctx.actor) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  return ctx.actor;
}

/** JSON success response with Set-Cookie headers forwarded from the auth library. */
export function jsonWithCookies(
  body: unknown,
  requestId: string,
  setCookies: string[],
  status = 200,
): Response {
  const headers = new Headers({ "x-request-id": requestId, "cache-control": "no-store" });
  for (const cookie of setCookies) headers.append("set-cookie", cookie);
  return Response.json(body, { status, headers });
}
