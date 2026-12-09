import { getRequestId, jsonError } from "@/server/http";

/** Unknown /api/v1/* routes return the standard JSON error envelope instead of an HTML 404. */
function notFound(request: Request) {
  return jsonError("NOT_FOUND", "Route not found.", getRequestId(request));
}

export {
  notFound as GET,
  notFound as POST,
  notFound as PUT,
  notFound as PATCH,
  notFound as DELETE,
};
