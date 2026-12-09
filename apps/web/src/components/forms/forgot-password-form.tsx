"use client";

import { api } from "@/lib/api";
import { EmailForm } from "./email-form";

export function ForgotPasswordForm() {
  return (
    <EmailForm
      submitLabel="Email me a reset link"
      pendingLabel="Sending…"
      onSubmitEmail={api.auth.forgotPassword}
    />
  );
}

export function ResendVerificationForm() {
  return (
    <EmailForm
      submitLabel="Send a new confirmation link"
      pendingLabel="Sending…"
      onSubmitEmail={api.auth.resendVerification}
    />
  );
}
