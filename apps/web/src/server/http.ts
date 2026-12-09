import "server-only";
import {
  REQUEST_ID_HEADER,
  httpStatusForError,
  type ErrorCode,
  type ErrorEnvelope,
} from "@repo/contracts";

/** Reuses an upstream request id (from the edge or a client) when it looks safe, otherwise creates one. */
export function getRequestId(request: Request): string {
  const incoming = request.headers.get(REQUEST_ID_HEADER);
  return incoming && /^[\w-]{8,128}$/.test(incoming) ? incoming : crypto.randomUUID();
}

const baseHeaders = (requestId: string) => ({
  [REQUEST_ID_HEADER]: requestId,
  "cache-control": "no-store",
});

/** `{ "data": … }` success response. */
export function jsonData<T>(data: T, requestId: string, status = 200): Response {
  return Response.json({ data }, { status, headers: baseHeaders(requestId) });
}

/** Error envelope response with the status mapped from the stable error code. */
export function jsonError(
  code: ErrorCode,
  message: string,
  requestId: string,
  details?: Record<string, unknown>,
): Response {
  const body: ErrorEnvelope = { error: { code, message, requestId, ...(details && { details }) } };
  return Response.json(body, { status: httpStatusForError(code), headers: baseHeaders(requestId) });
}

/** `{ "data": [...], "page": { "nextCursor" } }` list response (plus any extra top-level fields). */
export function jsonPage<R extends { data: unknown[]; page: { nextCursor: string | null } }>(
  result: R,
  requestId: string,
): Response {
  return Response.json(result, { headers: baseHeaders(requestId) });
}
