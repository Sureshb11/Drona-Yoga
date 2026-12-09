import { createApiClient } from "@repo/api-client";

/** Browser API client: same origin, httpOnly session cookie (never a token in JS). */
export const api = createApiClient({ baseUrl: "" });
