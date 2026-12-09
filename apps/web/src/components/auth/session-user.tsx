"use client";

import { createContext, use, type ReactNode } from "react";
import type { UserRole } from "@repo/contracts";

export interface SessionUser {
  name: string;
  email: string;
  role: UserRole;
}

const SessionUserContext = createContext<SessionUser | null>(null);

/** Shares the narrow signed-in user (no ids or permissions) with client components. */
export function SessionUserProvider({
  user,
  children,
}: {
  user: SessionUser;
  children: ReactNode;
}) {
  return <SessionUserContext value={user}>{children}</SessionUserContext>;
}

export function useSessionUser(): SessionUser {
  const user = use(SessionUserContext);
  if (!user) throw new Error("useSessionUser must be used inside an authenticated area.");
  return user;
}
