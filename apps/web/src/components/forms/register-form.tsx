"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { signUpRequestSchema } from "@repo/contracts";
import { PASSWORD_MIN_LENGTH } from "@repo/validation";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { toFormFailure, type FormFailure } from "./api-error";
import { FormStatus } from "./form-status";
import { focusFirstError, validateForm, type FieldErrors } from "./validate";

/** UI-only extension of the API contract: confirm password never leaves the browser. */
const registerFormSchema = signUpRequestSchema
  .extend({ confirmPassword: z.string() })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords don't match",
  });

export function RegisterForm() {
  const [errors, setErrors] = useState<FieldErrors>({});
  const [failure, setFailure] = useState<FormFailure | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const result = validateForm(registerFormSchema, {
      name: data.get("name"),
      email: data.get("email"),
      password: data.get("password"),
      confirmPassword: data.get("confirmPassword"),
      acceptTerms: data.get("acceptTerms") === "on",
    });
    setFailure(null);
    if (!result.success) {
      setErrors(result.errors);
      focusFirstError(form, result.errors);
      return;
    }
    setErrors({});
    setPending(true);
    try {
      const { confirmPassword: _confirm, ...body } = result.data;
      setDone((await api.auth.signUp(body)).message);
    } catch (error) {
      const next = toFormFailure(error);
      setFailure(next);
      setErrors(next.fieldErrors);
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <div className="flex flex-col gap-6">
        <FormStatus tone="success" title="Check your email">
          <p>{done}</p>
        </FormStatus>
        <p className="text-center text-sm text-muted-foreground">
          Confirmed already?{" "}
          <Link href="/login" className="font-medium text-primary-strong hover:underline">
            Log in
          </Link>
        </p>
      </div>
    );
  }

  const err = (name: string) => ({
    "aria-invalid": !!errors[name],
    "aria-describedby": errors[name] ? `${name}-error` : undefined,
  });

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-6">
      <FieldGroup className="gap-5">
        <Field data-invalid={!!errors.name}>
          <FieldLabel htmlFor="name">Full name</FieldLabel>
          <Input id="name" name="name" autoComplete="name" required {...err("name")} />
          <FieldError id="name-error">{errors.name}</FieldError>
        </Field>
        <Field data-invalid={!!errors.email}>
          <FieldLabel htmlFor="email">Email</FieldLabel>
          <Input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            {...err("email")}
          />
          <FieldError id="email-error">{errors.email}</FieldError>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              required
              {...err("password")}
            />
            <FieldDescription id="password-hint">
              At least {PASSWORD_MIN_LENGTH} characters.
            </FieldDescription>
            <FieldError id="password-error">{errors.password}</FieldError>
          </Field>
          <Field data-invalid={!!errors.confirmPassword}>
            <FieldLabel htmlFor="confirmPassword">Confirm password</FieldLabel>
            <Input
              id="confirmPassword"
              name="confirmPassword"
              type="password"
              autoComplete="new-password"
              required
              {...err("confirmPassword")}
            />
            <FieldError id="confirmPassword-error">{errors.confirmPassword}</FieldError>
          </Field>
        </div>
        <Field orientation="horizontal" data-invalid={!!errors.acceptTerms}>
          <Checkbox id="acceptTerms" name="acceptTerms" {...err("acceptTerms")} />
          <FieldLabel htmlFor="acceptTerms" className="font-normal">
            I agree to the terms of service and privacy policy
          </FieldLabel>
        </Field>
        <FieldError id="acceptTerms-error" className="-mt-3">
          {errors.acceptTerms}
        </FieldError>
      </FieldGroup>
      {failure && <FormStatus tone="error" title={failure.message} />}
      <Button type="submit" size="lg" className="w-full rounded-full" disabled={pending}>
        {pending ? "Creating your account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already practising with us?{" "}
        <Link href="/login" className="font-medium text-primary-strong hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}
