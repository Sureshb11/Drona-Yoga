import { ApiError } from "@repo/api-client";
import type { FieldErrors } from "./validate";

export interface FormFailure {
  code: string | null;
  message: string;
  fieldErrors: FieldErrors;
}

/** Turns a failed API call into a form-level message plus per-field messages. */
export function toFormFailure(error: unknown): FormFailure {
  if (!(error instanceof ApiError)) {
    return { code: null, message: "Something went wrong. Please try again.", fieldErrors: {} };
  }
  const fieldErrors: FieldErrors = {};
  for (const [field, messages] of Object.entries(error.details ?? {})) {
    if (Array.isArray(messages) && typeof messages[0] === "string")
      fieldErrors[field] = messages[0];
  }
  const message =
    error.code === "NETWORK_ERROR"
      ? "We couldn't reach the server. Check your connection and try again."
      : error.message;
  return { code: error.code, message, fieldErrors };
}
