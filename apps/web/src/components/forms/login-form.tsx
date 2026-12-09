"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { signInRequestSchema } from "@repo/contracts";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { postLoginPath } from "@/lib/auth-redirect";
import { toFormFailure, type FormFailure } from "./api-error";
import { FormStatus } from "./form-status";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

export function LoginForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const [pending, setPending] = useState(false);
  const [email, setEmail] = useState("");
  const [resent, setResent] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const result = validateForm(signInRequestSchema, Object.fromEntries(new FormData(form)));
    setFailure(null);
    setResent(null);
    if (!result.success) {
      setErrors(result.errors);
      focusFirstError(form, result.errors);
      return;
    }
    setErrors({});
    setEmail(result.data.email);
    setPending(true);
    try {
      const session = await api.auth.signIn(result.data);
      // Next.js keeps visited pages mounted but hidden (cacheComponents), so clear the password
      // instead of leaving it in the DOM of the hidden login page after navigating away.
      form.reset();
      const next = new URLSearchParams(window.location.search).get("next");
      router.replace(postLoginPath(next, session.user.role));
      router.refresh();
    } catch (error) {
      setFailure(toFormFailure(error));
      setPending(false);
    }
  }

  async function resend() {
    try {
      setResent((await api.auth.resendVerification(email)).message);
    } catch (error) {
      setResent(toFormFailure(error).message);
    }
  }

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <FieldGroup className="gap-5">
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
        <Field data-invalid={!!errors.password}>
          <div className="flex items-center justify-between">
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-primary-strong hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={!!errors.password}
            aria-describedby={errors.password ? "password-error" : undefined}
          />
          <FieldError id="password-error">{errors.password}</FieldError>
        </Field>
      </FieldGroup>
      {failure && (
        <FormStatus tone="error" title={failure.message}>
          {failure.code === "EMAIL_NOT_VERIFIED" &&
            (resent ? (
              <p>{resent}</p>
            ) : (
              <button
                type="button"
                onClick={() => void resend()}
                className="font-medium text-primary-strong underline"
              >
                Send a new confirmation link
              </button>
            ))}
        </FormStatus>
      )}
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={pending}>
        {pending ? "Logging in…" : "Log in"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/register" className="font-medium text-primary-strong hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}
