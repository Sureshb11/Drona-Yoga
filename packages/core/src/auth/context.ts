import type { Permission, UserRole, UserStatus } from "@repo/contracts";
import { AppError } from "../errors";

/** The authenticated caller, resolved on the server for every request. Never built from client input. */
export interface Actor {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
  role: UserRole;
  status: UserStatus;
  emailVerified: boolean;
  permissions: ReadonlySet<Permission>;
}

/** Request metadata recorded in audit logs. */
export interface RequestMeta {
  requestId: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export function requireActor(actor: Actor | null): Actor {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in to continue.");
  if (actor.status === "suspended") {
    throw new AppError("FORBIDDEN", "This account is suspended. Contact support for help.");
  }
  return actor;
}

export function hasPermission(actor: Actor, permission: Permission): boolean {
  return actor.permissions.has(permission);
}

/** Throws FORBIDDEN unless the actor holds every listed permission. */
export function requirePermission(actor: Actor | null, ...permissions: Permission[]): Actor {
  const current = requireActor(actor);
  if (!permissions.every((p) => current.permissions.has(p))) {
    throw new AppError("FORBIDDEN", "You don't have access to this.");
  }
  return current;
}

export function requireRole(actor: Actor | null, ...roles: UserRole[]): Actor {
  const current = requireActor(actor);
  if (!roles.includes(current.role))
    throw new AppError("FORBIDDEN", "You don't have access to this.");
  return current;
}
