import { PERMISSIONS, type Permission, type UserRole } from "@repo/contracts";
import { rolePermissions, type DbExecutor } from "@repo/db";
import { eq } from "drizzle-orm";

/**
 * Default grants, inserted by migration 0001 (a test keeps the two in sync). At runtime the
 * role_permissions table is the source of truth, so an empty table means no access.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  super_admin: PERMISSIONS,
  instructor: [
    "profile.read_own",
    "profile.update_own",
    "batches.read_assigned",
    "batch_members.manage_assigned",
    "classes.manage_assigned",
    "attendance.manage_assigned",
    "materials.manage_assigned",
    "messages.post",
    "messages.moderate",
    "announcements.publish",
  ],
  student: [
    "profile.read_own",
    "profile.update_own",
    "batches.read_enrolled",
    "classes.join",
    "attendance.read_own",
    "materials.read_enrolled",
    "messages.post",
    "subscriptions.read_own",
    "subscriptions.purchase",
    "payments.read_own",
  ],
};

const known = new Set<string>(PERMISSIONS);

/** Permissions granted to a role, read from the database. Unknown keys are ignored. */
export async function loadRolePermissions(db: DbExecutor, role: string): Promise<Permission[]> {
  const rows = await db
    .select({ key: rolePermissions.permissionKey })
    .from(rolePermissions)
    .where(eq(rolePermissions.roleKey, role));
  return rows
    .map((r) => r.key)
    .filter((key): key is Permission => known.has(key))
    .sort();
}
