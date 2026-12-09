import type { Metadata } from "next";
import { ResetPasswordForm } from "@/components/forms/reset-password-form";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default function ResetPasswordPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title">Choose a new password</h1>
        <p className="text-muted-foreground">
          You&apos;ll be signed out on every device, then you can log in with the new password.
        </p>
      </div>
      <ResetPasswordForm />
    </div>
  );
}
