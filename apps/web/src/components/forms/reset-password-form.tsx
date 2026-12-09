"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { resetPasswordRequestSchema } from "@repo/contracts";
import { PASSWORD_MIN_LENGTH } from "@repo/validation";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { toFormFailure, type FormFailure } from "./api-error";
import { FormStatus } from "./form-status";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

const resetFormSchema = resetPasswordRequestSchema
  .extend({ confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match",
  });

/**
 * Heading and form for /reset-password. Invite links (`invite=1`) set the first password of an
 * instructor account an admin created; the API call is the same.
 */
export function ResetPasswordView({ invite }: { invite: boolean }) {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title">{invite ? "Set your password" : "Choose a new password"}</h1>
        <p className="text-muted-foreground">
          {invite
            ? "Choose a password to activate your instructor account, then log in with it."
            : "You'll be signed out on every device, then you can log in with the new password."}
        </p>
      </div>
      <ResetPasswordForm invite={invite} />
    </div>
  );
}

/** Reads `invite=1` from the URL; render inside a Suspense boundary. */
export function ResetPasswordFromUrl() {
  return <ResetPasswordView invite={useSearchParams().get("invite") === "1"} />;
}

export function ResetPasswordForm({ invite = false }: { invite?: boolean }) {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    // The token comes from the emailed link and is only ever sent to our own API.
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    const result = validateForm(resetFormSchema, {
      token,
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
    });
    setFailure(null);
    if (!result.success) {
      if (result.errors.token) {
        setFailure({
          code: "VALIDATION_FAILED",
          message: invite
            ? "This invite link is incomplete. Ask your admin to resend it."
            : "This reset link is incomplete. Request a new one.",
          fieldErrors: {},
        });
      }
      setErrors(result.errors);
      focusFirstError(form, result.errors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      setDone((await api.auth.resetPassword(result.data.token, result.data.password)).message);
    } catch (error) {
      setFailure(toFormFailure(error));
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <FormStatus tone="success" title={invite ? "Password set" : "Password changed"}>
          <p>{done}</p>
        </FormStatus>
        <Button asChild size="lg" className="w-full rounded-full">
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    );
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.password}>
          <FieldLabel htmlFor="password">{invite ? "Password" : "New password"}</FieldLabel>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={!!errors.password}
            aria-describedby="password-hint password-error"
          />
          <FieldDescription id="password-hint">
            At least {PASSWORD_MIN_LENGTH} characters.
          </FieldDescription>
          <FieldError id="password-error">{errors.password}</FieldError>
        </Field>
        <Field data-invalid={!!errors.confirmPassword}>
          <FieldLabel htmlFor="confirmPassword">
            {invite ? "Confirm password" : "Confirm new password"}
          </FieldLabel>
          <Input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            aria-invalid={!!errors.confirmPassword}
            aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
          />
          <FieldError id="confirmPassword-error">{errors.confirmPassword}</FieldError>
        </Field>
      </FieldGroup>
      {failure && (
        <FormStatus tone="error" title={failure.message}>
          {invite ? <p>Ask your admin to resend the invite, or request a reset link.</p> : null}
          <Link href="/forgot-password" className="font-medium text-primary-strong underline">
            Request a new reset link
          </Link>
        </FormStatus>
      )}
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={pending}>
        {pending ? "Saving…" : invite ? "Set your password" : "Set new password"}
      </Button>
    </form>
  );
}
