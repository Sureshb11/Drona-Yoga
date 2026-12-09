import type { Permission } from "@repo/contracts";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/ui";
import { usePermissions } from "./access";

/**
 * Renders an admin screen only for accounts the server granted `permission` (or any one of a
 * list); everyone else sees "Admins only". Cosmetic: the server refuses the requests anyway.
 */
export function AdminOnly({
  permission,
  children,
}: {
  permission: Permission | readonly Permission[];
  children: ReactNode;
}) {
  const permissions = usePermissions();
  const needed: readonly Permission[] = typeof permission === "string" ? [permission] : permission;
  if (!needed.some((p) => permissions.has(p)))
    return (
      <EmptyState
        icon="lock-closed-outline"
        title="Admins only"
        description="This part of the app is for the people who run the studio."
      />
    );
  return children;
}
