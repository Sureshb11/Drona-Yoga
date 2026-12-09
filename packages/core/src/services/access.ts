import type { BatchViewerRole, Permission } from "@repo/contracts";
import { batchMembers, batches, type DbExecutor } from "@repo/db";
import { and, eq } from "drizzle-orm";
import { requireActor, type Actor } from "../auth/context";
import { AppError } from "../errors";

export type BatchRow = typeof batches.$inferSelect;
export type MemberRow = typeof batchMembers.$inferSelect;

export interface BatchAccess {
  batch: BatchRow;
  viewerRole: BatchViewerRole;
  /** The caller's active membership (null for admins who aren't members). */
  membership: MemberRow | null;
  /** Admin, or an instructor assigned to this batch. */
  isStaff: boolean;
}

const NOT_FOUND = "Batch not found.";

/**
 * Resolves how the caller relates to a batch. Non-members get NOT_FOUND, so the response never
 * confirms that a batch they can't see exists. `lock` takes a row lock (inside a transaction)
 * for operations that check capacity or membership before writing.
 */
export async function loadBatchAccess(
  db: DbExecutor,
  actorOrNull: Actor | null,
  batchId: string,
  options: { lock?: boolean } = {},
): Promise<BatchAccess> {
  const actor = requireActor(actorOrNull);
  const query = db.select().from(batches).where(eq(batches.id, batchId));
  const [batch] = options.lock ? await query.for("update") : await query;
  if (!batch) throw new AppError("NOT_FOUND", NOT_FOUND);

  const [membership] = await db
    .select()
    .from(batchMembers)
    .where(
      and(
        eq(batchMembers.batchId, batchId),
        eq(batchMembers.userId, actor.userId),
        eq(batchMembers.status, "active"),
      ),
    );

  if (actor.role === "super_admin") {
    return { batch, viewerRole: "admin", membership: membership ?? null, isStaff: true };
  }
  if (!membership) throw new AppError("NOT_FOUND", NOT_FOUND);
  if (membership.memberRole === "student") {
    if (actor.role !== "student") throw new AppError("NOT_FOUND", NOT_FOUND);
    if (!actor.permissions.has("batches.read_enrolled")) throw forbidden();
    return { batch, viewerRole: "student", membership, isStaff: false };
  }
  if (actor.role !== "instructor") throw new AppError("NOT_FOUND", NOT_FOUND);
  if (!actor.permissions.has("batches.read_assigned")) throw forbidden();
  return { batch, viewerRole: "instructor", membership, isStaff: true };
}

export function forbidden(message = "You don't have access to this.") {
  return new AppError("FORBIDDEN", message);
}

/** Staff action on a batch: admins, or assigned instructors holding `permission`. */
export function requireStaff(actor: Actor, access: BatchAccess, permission: Permission): void {
  if (!access.isStaff || !actor.permissions.has(permission)) throw forbidden();
}

export function requireAdmin(actor: Actor, access: BatchAccess): void {
  if (access.viewerRole !== "admin") throw forbidden();
}
