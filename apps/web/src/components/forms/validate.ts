import type { z } from "zod";

export type FieldErrors = Partial<Record<string, string>>;

/** Validates form values with a contract schema and returns the first message per field. */
export function validateForm<T extends z.ZodType>(
  schema: T,
  values: unknown,
): { success: true; data: z.output<T> } | { success: false; errors: FieldErrors } {
  const result = schema.safeParse(values);
  if (result.success) return { success: true, data: result.data };
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join(".") || "form";
    errors[key] ??= issue.message;
  }
  return { success: false, errors };
}

/** Moves focus to the first invalid control so keyboard and screen-reader users land on it. */
export function focusFirstError(form: HTMLFormElement, errors: FieldErrors) {
  const first = Object.keys(errors)[0];
  if (!first) return;
  const el = form.querySelector<HTMLElement>(`[name="${first}"]`);
  el?.focus();
}
