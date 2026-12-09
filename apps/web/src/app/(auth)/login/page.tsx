import type { Metadata } from "next";
import { LoginForm } from "@/components/forms/login-form";
import { serverEnv } from "@/env/server";

export const metadata: Metadata = { title: "Log in" };

export default function LoginPage() {
  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-title">Welcome back</h1>
        <p className="text-muted-foreground">Log in to join your classes and batch groups.</p>
      </div>
      <LoginForm />
      {serverEnv.APP_ENV === "development" && (
        <div className="rounded-xl border border-dashed p-4 text-sm">
          <p className="font-medium">Local development</p>
          <p className="mt-1 text-muted-foreground">
            Run <code>pnpm db:seed</code> to create an admin, instructor and student account. Their
            emails, and where to find the shared development password, are in docs/DEVELOPMENT.md.
          </p>
        </div>
      )}
    </div>
  );
}
