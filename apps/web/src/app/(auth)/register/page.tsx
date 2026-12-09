import type { Metadata } from "next";
import { RegisterForm } from "@/components/forms/register-form";

export const metadata: Metadata = { title: "Create your account" };

export default function RegisterPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title">Begin your practice</h1>
        <p className="text-muted-foreground">
          Create an account, choose a membership and join a batch that fits your day.
        </p>
      </div>
      <RegisterForm />
    </div>
  );
}
