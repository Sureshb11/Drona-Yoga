import type { AdminUser, ListUsersQuery, UpdateUserRequest, UserRole } from "@repo/contracts";
import {
  instructors,
  profiles,
  sessions,
  students,
  users,
  type Database,
  type Transaction,
} from "@repo/db";
import { and, desc, eq, ilike, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { requirePermission, type Actor, type RequestMeta } from "../auth/context";
import { AppError } from "../errors";
import { recordAudit } from "./audit";
import { decodeCursor, encodeCursor, escapeLike } from "./pagination";

type UserRow = typeof users.$inferSelect;

function toAdminUser(user: UserRow): AdminUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role as UserRole,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    lastActiveAt: user.lastActiveAt?.toISOString() ?? null,
  };
}

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "instructor"
  );
}

/** Makes sure the role-specific record exists after a role change (never deletes the old one). */
async function ensureRoleRecord(tx: Transaction, user: UserRow, role: UserRole): Promise<void> {
  await tx.insert(profiles).values({ userId: user.id }).onConflictDoNothing();
  if (role === "student") {
    await tx.insert(students).values({ userId: user.id }).onConflictDoNothing();
  }
  if (role === "instructor") {
    const slug = `${slugify(user.name)}-${user.id.slice(0, 6)}`;
    await tx
      .insert(instructors)
      .values({ userId: user.id, slug, title: "Yoga instructor" })
      .onConflictDoNothing();
  }
}

export function createUserAdminService(deps: { db: Database }) {
  const { db } = deps;

  return {
    async list(actor: Actor, query: ListUsersQuery) {
      requirePermission(actor, "users.read");
      const cursor = decodeCursor(query.cursor);
      const filters: SQL[] = [];
      if (query.role) filters.push(eq(users.role, query.role));
      if (query.status) filters.push(eq(users.status, query.status));
      if (query.q) {
        const pattern = `%${escapeLike(query.q)}%`;
        filters.push(or(ilike(users.name, pattern), ilike(users.email, pattern))!);
      }
      if (cursor) {
        filters.push(
          or(
            lt(users.createdAt, cursor.createdAt),
            and(eq(users.createdAt, cursor.createdAt), lt(users.id, cursor.id)),
          )!,
        );
      }
      const rows = await db
        .select()
        .from(users)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: page.map(toAdminUser),
        nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
      };
    },

    async get(actor: Actor, userId: string): Promise<AdminUser> {
      requirePermission(actor, "users.read");
      const [user] = await db.select().from(users).where(eq(users.id, userId));
      if (!user) throw new AppError("NOT_FOUND", "User not found.");
      return toAdminUser(user);
    },

    /**
     * Changes a user's role and/or status atomically: row lock, safety checks, role record,
     * session revocation on suspension and the audit entry all commit together or not at all.
     */
    async update(
      actor: Actor,
      userId: string,
      input: UpdateUserRequest,
      meta: RequestMeta,
    ): Promise<AdminUser> {
      requirePermission(actor, "users.manage");
      const updated = await db.transaction(async (tx) => {
        const [target] = await tx.select().from(users).where(eq(users.id, userId)).for("update");
        if (!target) throw new AppError("NOT_FOUND", "User not found.");

        const nextRole = (input.role ?? target.role) as UserRole;
        const nextStatus = input.status ?? target.status;
        const losesAdmin =
          target.role === "super_admin" &&
          (nextRole !== "super_admin" || nextStatus === "suspended");

        if (target.id === actor.userId && losesAdmin) {
          throw new AppError("BUSINESS_RULE_VIOLATION", "You can't remove your own admin access.");
        }
        if (losesAdmin) {
          const [{ count } = { count: 0 }] = await tx
            .select({ count: sql<number>`count(*)::int` })
            .from(users)
            .where(
              and(
                eq(users.role, "super_admin"),
                eq(users.status, "active"),
                ne(users.id, target.id),
              ),
            );
          if (count === 0) {
            throw new AppError(
              "BUSINESS_RULE_VIOLATION",
              "The platform must keep at least one active admin.",
            );
          }
        }
        if (nextRole === target.role && nextStatus === target.status) return target;

        const [row] = await tx
          .update(users)
          .set({ role: nextRole, status: nextStatus })
          .where(eq(users.id, target.id))
          .returning();
        await ensureRoleRecord(tx, row!, nextRole);
        if (nextStatus === "suspended") {
          // Sessions are credentials, not history: revoking them signs the user out everywhere.
          await tx.delete(sessions).where(eq(sessions.userId, target.id));
        }
        await recordAudit(tx, {
          actor,
          action: "user.access_changed",
          entityType: "user",
          entityId: target.id,
          before: { role: target.role, status: target.status },
          after: { role: nextRole, status: nextStatus, reason: input.reason },
          meta,
        });
        return row!;
      });
      return toAdminUser(updated);
    },
  };
}

export type UserAdminService = ReturnType<typeof createUserAdminService>;
