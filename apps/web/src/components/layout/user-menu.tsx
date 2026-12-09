"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChevronDown, LogOut, User } from "lucide-react";
import { useSessionUser } from "@/components/auth/session-user";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api } from "@/lib/api";
import type { AppArea } from "@/lib/navigation";

/** `showPreview`: the profile page still renders development data, so it is linked only in the UI preview. */
export function UserMenu({ area, showPreview }: { area: AppArea; showPreview: boolean }) {
  const user = useSessionUser();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await api.auth.signOut();
    } catch {
      // The session may already be gone; the login page is the right place either way.
    }
    router.replace("/login");
    router.refresh();
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-2" aria-label="Account menu">
          <UserAvatar name={user.name} src={null} className="size-8" />
          <span className="hidden max-w-36 truncate text-sm font-medium sm:inline">
            {user.name}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="flex flex-col gap-0.5">
          <span className="truncate">{user.name}</span>
          <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {area === "student" && showPreview && (
          <DropdownMenuItem asChild>
            <Link href="/student/profile">
              <User aria-hidden="true" />
              My profile
            </Link>
          </DropdownMenuItem>
        )}
        <DropdownMenuItem disabled={signingOut} onSelect={() => void signOut()}>
          <LogOut aria-hidden="true" />
          {signingOut ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
