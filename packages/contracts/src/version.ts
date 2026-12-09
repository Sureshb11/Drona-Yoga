/** Current REST API version. Breaking changes go to a new version; v1 only changes additively. */
export const API_VERSION = "v1" as const;
export const API_BASE_PATH = `/api/${API_VERSION}` as const;

/** Header carrying the per-request correlation id (echoed in error envelopes). */
export const REQUEST_ID_HEADER = "x-request-id" as const;

/** Sent by the mobile app ("mobile") so sign-in returns a bearer token instead of relying on cookies. */
export const CLIENT_PLATFORM_HEADER = "x-client-platform" as const;
