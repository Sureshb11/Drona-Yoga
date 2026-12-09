import { z } from "zod";

/**
 * Stable machine-readable error codes. Clients (web and mobile) branch on these, never on messages.
 * Adding a code is non-breaking; renaming or removing one is breaking.
 */
export const ERROR_HTTP_STATUS = {
  VALIDATION_FAILED: 400,
  UNAUTHENTICATED: 401,
  EMAIL_NOT_VERIFIED: 403,
  FORBIDDEN: 403,
  SUBSCRIPTION_REQUIRED: 403,
  ADDON_REQUIRED: 403,
  NOT_ENROLLED: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  BUSINESS_RULE_VIOLATION: 422,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_HTTP_STATUS;
export const ERROR_CODES = Object.keys(ERROR_HTTP_STATUS) as [ErrorCode, ...ErrorCode[]];
export const errorCodeSchema = z.enum(ERROR_CODES);

export function httpStatusForError(code: ErrorCode): number {
  return ERROR_HTTP_STATUS[code];
}
