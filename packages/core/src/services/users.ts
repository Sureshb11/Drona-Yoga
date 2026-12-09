import { randomBytes } from "node:crypto";
import type {
  AdminUser,
  InviteUserRequest,
  ListUsersQuery,
  UpdateUserRequest,
  UserRole,
} from "@repo/contracts";
import {
  accounts,
  instructors,
  profiles,
  sessions,
  students,
  users,
  verifications,
  type Database,
  type DbExecutor,
  type Transaction,
} from "@repo/db";
import { and, desc, eq, ilike, like, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { AuthConfig } from "../auth/better-auth";
import { requirePermission, requireRole, type Actor, type RequestMeta } from "../auth/context";
import type { EmailProvider } from "../email/provider";
import { inviteMessage } from "../email/templates";
import { AppError, isUniqueViolation } from "../errors";
import { recordAudit } from "./audit";
import { decodeCursor, encodeCursor, escapeLike } from "./pagination";
import { consumeRateLimit, RATE_LIMITS } from "./rate-limit";

type UserRow = typeof users.$inferSelect;

/** How long an instructor invite link stays valid. */
export const INVITE_TTL_SECONDS = 60 * 60 * 24 * 7;

/** Better Auth's reset-password identifier: its resetPassword endpoint redeems these rows. */
const RESET_PREFIX = "reset-password:";

/** True while the user has no password (an invite that hasn't been accepted). */
// Columns are written out qualified: inside a raw fragment Drizzle renders bare column names,
// and a bare "id" in the subquery would resolve to accounts.id.
const invitePendingSql = sql<boolean>`not exists (select 1 from ${accounts} as credential where credential.user_id = ${users}.id and credential.provider_id = 'credential')`;

const adminUserColumns = { user: users, invitePending: invitePendingSql };

async function loadAdminUser(db: DbExecutor, userId: string): Promise<AdminUser | null> {
  const [row] = await db.select(adminUserColumns).from(users).where(eq(users.id, userId));
  return row ? toAdminUser(row.user, row.invitePending) : null;
}

/** Appends `invite=1` so the reset page can show "Set your password". */
export function inviteLink(resetUrl: string): string {
  return `${resetUrl}${resetUrl.includes("?") ? "&" : "?"}invite=1`;
}

function toAdminUser(user: UserRow, invitePending: boolean): AdminUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerified: user.emailVerified,
    role: user.role as UserRole,
    status: user.status,
    createdAt: user.createdAt.toISOString(),
    lastActiveAt: user.lastActiveAt?.toISOString() ?? null,
    invitePending: Boolean(invitePending),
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

export function createUserAdminService(deps: {
  db: Database;
  email: EmailProvider;
  appName: string;
  links: AuthConfig["links"];
  now?: () => Date;
}) {
  const { db, email, appName, links } = deps;
  const now = deps.now ?? (() => new Date());

  /** Writes a fresh single-use invite token for the user and returns it. */
  async function issueInviteToken(tx: Transaction, userId: string): Promise<string> {
    // 32 url-safe characters (192 bits); Better Auth looks the row up by this identifier.
    const token = randomBytes(24).toString("base64url");
    await tx.insert(verifications).values({
      identifier: `${RESET_PREFIX}${token}`,
      value: userId,
      expiresAt: new Date(now().getTime() + INVITE_TTL_SECONDS * 1000),
    });
    return token;
  }

  /** Emails the invite. Runs after commit, so a rolled-back invite never sends. */
  async function sendInvite(user: { email: string; name: string }, token: string) {
    try {
      await email.send(
        inviteMessage({
          appName,
          to: user.email,
          name: user.name,
          url: inviteLink(links.resetPassword(token)),
        }),
      );
    } catch (error) {
      throw new AppError(
        "SERVICE_UNAVAILABLE",
        "The invite was saved but the email could not be sent. Try Resend invite in a moment.",
        { cause: error },
      );
    }
  }

  function requireInviter(actor: Actor | null): Actor {
    requirePermission(actor, "users.manage");
    return requireRole(actor, "super_admin");
  }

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
        .select(adminUserColumns)
        .from(users)
        .where(filters.length ? and(...filters) : undefined)
        .orderBy(desc(users.createdAt), desc(users.id))
        .limit(query.limit + 1);
      const page = rows.slice(0, query.limit);
      const last = page.at(-1);
      return {
        data: page.map((row) => toAdminUser(row.user, row.invitePending)),
        nextCursor: rows.length > query.limit && last ? encodeCursor(last.user) : null,
      };
    },

    async get(actor: Actor, userId: string): Promise<AdminUser> {
      requirePermission(actor, "users.read");
      const user = await loadAdminUser(db, userId);
      if (!user) throw new AppError("NOT_FOUND", "User not found.");
      return user;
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
      return (await loadAdminUser(db, updated.id))!;
    },

    /**
     * Creates an instructor account and emails a link to choose the first password. The user,
     * profile, instructor record, invite token and audit entry commit together; the email is
     * sent only after the commit. The account has no password (so no sign-in) until the link
     * is used: Better Auth's resetPassword creates the credential when it is missing.
     */
    async invite(actor: Actor, input: InviteUserRequest, meta: RequestMeta): Promise<AdminUser> {
      requireInviter(actor);
      await consumeRateLimit(db, `admin-invite:user:${actor.userId}`, RATE_LIMITS.adminInvite);
      const duplicate = () =>
        new AppError(
          "CONFLICT",
          "An account with this email already exists. Change its role instead.",
        );
      let created: { user: UserRow; token: string };
      try {
        created = await db.transaction(async (tx) => {
          const [existing] = await tx
            .select({ id: users.id })
            .from(users)
            .where(sql`lower(${users.email}) = ${input.email.toLowerCase()}`);
          if (existing) throw duplicate();
          const [user] = await tx
            .insert(users)
            .values({
              name: input.name,
              email: input.email,
              emailVerified: true,
              role: "instructor",
              status: "active",
            })
            .returning();
          // A direct insert skips Better Auth's create hook, so add the role records here.
          await ensureRoleRecord(tx, user!, "instructor");
          const token = await issueInviteToken(tx, user!.id);
          await recordAudit(tx, {
            actor,
            action: "user.invited",
            entityType: "user",
            entityId: user!.id,
            after: { name: user!.name, email: user!.email, role: "instructor" },
            meta,
          });
          return { user: user!, token };
        });
      } catch (error) {
        if (isUniqueViolation(error)) throw duplicate();
        throw error;
      }
      await sendInvite(created.user, created.token);
      return toAdminUser(created.user, true);
    },

    /** Replaces a pending invite's link (the old one stops working) and emails the new one. */
    async resendInvite(actor: Actor, userId: string, meta: RequestMeta): Promise<AdminUser> {
      requireInviter(actor);
      await consumeRateLimit(db, `admin-invite:user:${actor.userId}`, RATE_LIMITS.adminInvite);
      const { user, token } = await db.transaction(async (tx) => {
        const [row] = await tx
          .select(adminUserColumns)
          .from(users)
          .where(eq(users.id, userId))
          .for("update", { of: users });
        if (!row) throw new AppError("NOT_FOUND", "User not found.");
        if (!row.invitePending) {
          throw new AppError(
            "BUSINESS_RULE_VIOLATION",
            "This person has already set a password, so there is no invite to resend.",
          );
        }
        if (row.user.status === "suspended") {
          throw new AppError("BUSINESS_RULE_VIOLATION", "Reactivate this account first.");
        }
        await tx
          .delete(verifications)
          .where(
            and(
              eq(verifications.value, userId),
              like(verifications.identifier, `${RESET_PREFIX}%`),
            ),
          );
        const token = await issueInviteToken(tx, userId);
        await recordAudit(tx, {
          actor,
          action: "user.invite_resent",
          entityType: "user",
          entityId: userId,
          meta,
        });
        return { user: row.user, token };
      });
      await sendInvite(user, token);
      return toAdminUser(user, true);
    },
  };
}

export type UserAdminService = ReturnType<typeof createUserAdminService>;
