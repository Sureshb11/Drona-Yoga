import type { Metadata } from "next";
import { VerifyEmailPanel } from "@/components/forms/verify-email-panel";

export const metadata: Metadata = { title: "Confirm your email", referrer: "no-referrer" };

export default function VerifyEmailPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title">Confirm your email</h1>
        <p className="text-muted-foreground">One last step before you can log in.</p>
      </div>
      <VerifyEmailPanel />
    </div>
  );
}
