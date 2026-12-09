"use client";

import { inviteUserRequestSchema, type AdminUser } from "@repo/contracts";
import { UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toFormFailure } from "@/components/forms/api-error";
import { FormStatus } from "@/components/forms/form-status";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api";

/**
 * Name and email for a new instructor. The server creates the account and emails a link to
 * choose a password (valid 7 days); only a super admin may invite.
 */
function InviteForm({ onInvited }: { onInvited: (user: AdminUser) => void }) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const parsed = inviteUserRequestSchema.safeParse({
      name: data.get("name"),
      email: data.get("email"),
      role: "instructor",
    });
    if (!parsed.success) {
      setError("Enter the instructor's name and a valid email address.");
      return;
    }
    setPending(true);
    setError(null);
    setSentTo(null);
    try {
      const user = await api.admin.inviteUser(parsed.data);
      setSentTo(user.email);
      form.reset();
      onInvited(user);
    } catch (e) {
      setError(toFormFailure(e).message);
    } finally {
      setPending(false);
    }
  }

  return (
    <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-5 px-4 pb-6">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Name
        <Input name="name" autoComplete="off" maxLength={100} required />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Email
        <Input name="email" type="email" autoComplete="off" maxLength={254} required />
      </label>
      {error && <FormStatus tone="error" title={error} />}
      {sentTo && (
        <FormStatus tone="success" title={`Invite sent to ${sentTo}`}>
          <p>The link to choose a password expires in 7 days. You can resend it from Users.</p>
        </FormStatus>
      )}
      <div className="flex justify-end">
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Send invite"}
        </Button>
      </div>
    </form>
  );
}

/** "Invite instructor" button with its sheet. */
export function InviteInstructorButton({
  onInvited,
  variant = "default",
}: {
  onInvited?: (user: AdminUser) => void;
  variant?: "default" | "outline";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <UserPlus aria-hidden="true" />
        Invite instructor
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Invite an instructor</SheetTitle>
            <SheetDescription>
              They get an email with a link to choose a password, then sign in as an instructor.
            </SheetDescription>
          </SheetHeader>
          {open && <InviteForm onInvited={(user) => onInvited?.(user)} />}
        </SheetContent>
      </Sheet>
    </>
  );
}
