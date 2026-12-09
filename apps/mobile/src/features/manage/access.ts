import type { Permission } from "@repo/contracts";
import { useSession } from "@/features/auth/auth-provider";

/**
 * What the server says this account may do (sent with the session). The app only uses it to
 * show or hide admin screens; every request is still checked on the server.
 */
export function usePermissions(): ReadonlySet<Permission> {
  const { permissions } = useSession();
  return new Set(permissions);
}

/** The permissions that open a part of the Manage area; holding any shows the Manage tab. */
export const MANAGE_PERMISSIONS = [
  "users.manage",
  "batches.manage",
  "subscriptions.manage",
  "plans.manage",
  "payments.read_all",
  "reports.read",
  "audit_logs.read",
] as const satisfies readonly Permission[];

export function canOpenManage(permissions: ReadonlySet<Permission>): boolean {
  return MANAGE_PERMISSIONS.some((p) => permissions.has(p));
}
