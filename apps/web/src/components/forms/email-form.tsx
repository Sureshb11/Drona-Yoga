"use client";

import { useState, type FormEvent } from "react";
import { emailRequestSchema, type Acknowledgement } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toFormFailure, type FormFailure } from "./api-error";
import { FormStatus } from "./form-status";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

/** Single email field that calls an endpoint answering with a neutral acknowledgement. */
export function EmailForm({
  submitLabel,
  pendingLabel,
  onSubmitEmail,
}: {
  submitLabel: string;
  pendingLabel: string;
  onSubmitEmail: (email: string) => Promise<Acknowledgement>;
}) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = validateForm(emailRequestSchema, Object.fromEntries(new FormData(form)));
    setFailure(null);
    if (!result.success) {
      setErrors(result.errors);
      focusFirstError(form, result.errors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      setDone((await onSubmitEmail(result.data.email)).message);
    } catch (error) {
      setFailure(toFormFailure(error));
    } finally {
      setPending(false);
    }
  }

  if (done)
    return (
      <FormStatus tone="success" title="Check your email">
        <p>{done}</p>
      </FormStatus>
    );

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <Field data-invalid={!!errors.email}>
        <FieldLabel htmlFor="email">Email</FieldLabel>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={!!errors.email}
          aria-describedby={errors.email ? "email-error" : undefined}
        />
        <FieldError id="email-error">{errors.email}</FieldError>
      </Field>
      {failure && <FormStatus tone="error" title={failure.message} />}
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={pending}>
        {pending ? pendingLabel : submitLabel}
      </Button>
    </form>
  );
}
