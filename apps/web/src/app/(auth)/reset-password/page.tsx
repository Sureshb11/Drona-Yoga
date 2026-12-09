import type { Metadata } from "next";
import { Suspense } from "react";
import { ResetPasswordFromUrl, ResetPasswordView } from "@/components/forms/reset-password-form";

export const metadata: Metadata = { title: "Choose a password", referrer: "no-referrer" };

/** Password reset, and the first password for invited instructors (`?invite=1`). */
export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<ResetPasswordView invite={false} />}>
      <ResetPasswordFromUrl />
    </Suspense>
  );
}
