/**
 * Sentry privacy settings for the web app (browser and server). Event redaction lives in
 * `@repo/validation` (`scrubEvent`), shared with the mobile app.
 */
import type { NodeOptions } from "@sentry/nextjs";

/**
 * Sentry 11 `dataCollection`: its defaults collect user info, cookies, headers, bodies, query
 * strings, database values and stack-frame variables, so every category is set here. Only a few
 * harmless request headers are kept.
 */
export const PRIVATE_DATA_COLLECTION: NonNullable<NodeOptions["dataCollection"]> = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: { allow: ["user-agent", "accept", "content-type"] }, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

export { scrubBreadcrumb, scrubEvent, scrubUrl } from "@repo/validation";
