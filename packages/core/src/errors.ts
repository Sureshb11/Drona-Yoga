import type { ErrorCode } from "@repo/contracts";

/**
 * A failure that is safe to show to the client. Anything else that is thrown is treated as an
 * internal error: logged with the request id and returned as a generic message.
 */
// A registry symbol, so the check also holds across duplicate module instances (dev hot reload
// keeps the core singleton from an older copy of this module).
const APP_ERROR_BRAND = Symbol.for("@repo/core/AppError");

export class AppError extends Error {
  readonly [APP_ERROR_BRAND] = true;
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;
  /** Seconds the client should wait before retrying (rate limits). */
  readonly retryAfter: number | undefined;

  constructor(
    code: ErrorCode,
    message: string,
    options: { details?: Record<string, unknown>; retryAfter?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "AppError";
    this.code = code;
    this.details = options.details;
    this.retryAfter = options.retryAfter;
  }
}

export const isAppError = (error: unknown): error is AppError =>
  typeof error === "object" &&
  error !== null &&
  (error as { [APP_ERROR_BRAND]?: unknown })[APP_ERROR_BRAND] === true;

/** Postgres unique-violation (SQLSTATE 23505), looking through driver/ORM wrappers. */
export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; current && depth < 5; depth++) {
    if ((current as { code?: unknown }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}
