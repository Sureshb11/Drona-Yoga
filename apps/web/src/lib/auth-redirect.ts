import type { UserRole } from "@repo/contracts";
import type { AppArea } from "@/lib/navigation";

/** Each role has exactly one workspace. */
export const AREA_FOR_ROLE: Record<UserRole, AppArea> = {
  student: "student",
  instructor: "instructor",
  super_admin: "admin",
};

export const homeForRole = (role: UserRole) => `/${AREA_FOR_ROLE[role]}`;

/**
 * A post-login destination from the `next` query parameter. Only same-site paths are allowed
 * (no "//host" or "/\\host" tricks), so the login page can't be used as an open redirect.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\"))
    return null;
  if (/[\r\n\t]/.test(next)) return null;
  return next;
}

/**
 * Where to go after signing in: `next` when it is safe and not inside another role's workspace
 * (which would only show a 404), otherwise the user's own workspace.
 */
export function postLoginPath(next: string | null | undefined, role: UserRole): string {
  const path = safeNextPath(next);
  if (!path) return homeForRole(role);
  const area = Object.values(AREA_FOR_ROLE).find(
    (a) => path === `/${a}` || path.startsWith(`/${a}/`) || path.startsWith(`/${a}?`),
  );
  return area && area !== AREA_FOR_ROLE[role] ? homeForRole(role) : path;
}
