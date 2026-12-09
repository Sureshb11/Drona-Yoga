"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { toFormFailure } from "./api-error";
import { FormStatus } from "./form-status";
import { ResendVerificationForm } from "./forgot-password-form";

/**
 * Confirms the email only when the person presses the button, so link scanners that open
 * emails automatically can't confirm an address on someone's behalf.
 */
export function VerifyEmailPanel() {
  const [state, setState] = useState<
    { kind: "idle" | "pending" } | { kind: "done" | "failed"; message: string }
  >({ kind: "idle" });

  async function confirm() {
    const token = new URLSearchParams(window.location.search).get("token") ?? "";
    setState({ kind: "pending" });
    try {
      setState({ kind: "done", message: (await api.auth.verifyEmail(token)).message });
    } catch (error) {
      setState({ kind: "failed", message: toFormFailure(error).message });
    }
  }

  if (state.kind === "done") {
    return (
      <div className="flex flex-col gap-6">
        <FormStatus tone="success" title="Email confirmed">
          <p>{state.message}</p>
        </FormStatus>
        <Button asChild size="lg" className="w-full rounded-full">
          <Link href="/login">Log in</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {state.kind === "failed" && <FormStatus tone="error" title={state.message} />}
      {state.kind === "failed" ? (
        <ResendVerificationForm />
      ) : (
        <Button
          size="lg"
          className="w-full rounded-full"
          disabled={state.kind === "pending"}
          onClick={() => void confirm()}
        >
          {state.kind === "pending" ? "Confirming…" : "Confirm my email"}
        </Button>
      )}
    </div>
  );
}
