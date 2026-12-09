import type { ErrorCode } from "@repo/contracts";

/** Thrown for any failed API call. `code` mirrors the server's stable error codes. */
export class ApiError extends Error {
  readonly code: ErrorCode | "NETWORK_ERROR" | "INVALID_RESPONSE";
  readonly status: number;
  readonly requestId: string | undefined;
  readonly details: Record<string, unknown> | undefined;

  constructor(init: {
    code: ApiError["code"];
    message: string;
    status: number;
    requestId?: string | undefined;
    details?: Record<string, unknown> | undefined;
    cause?: unknown;
  }) {
    super(init.message, { cause: init.cause });
    this.name = "ApiError";
    this.code = init.code;
    this.status = init.status;
    this.requestId = init.requestId;
    this.details = init.details;
  }
}
