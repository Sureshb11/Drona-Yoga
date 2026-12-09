import { profiles, users, type Database } from "@repo/db";
import { and, eq, sql } from "drizzle-orm";
import { AppError } from "../errors";
import { recordAudit } from "./audit";

/**
 * Makes the first platform admin on a fresh deployment (the CLI `pnpm admin:bootstrap`).
 *
 * The person registers through the normal sign-up and confirms their email first, so this never
 * creates accounts or handles passwords. It only works while there is no active admin. After that,
 * admins grant access in the app (`PATCH /admin/users/{id}`, audit logged).
 */
export async function bootstrapFirstAdmin(
  db: Database,
  input: { email: string },
): Promise<{ userId: string; email: string }> {
  const email = input.email.trim().toLowerCase();
  return db.transaction(async (tx) => {
    // Two concurrent runs serialize here, so only one of them can find "no admin yet".
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bootstrap-first-admin'))`);

    const [{ count } = { count: 0 }] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(and(eq(users.role, "super_admin"), eq(users.status, "active")));
    if (count > 0) {
      throw new AppError(
        "BUSINESS_RULE_VIOLATION",
        "An active admin already exists. Grant admin access from the admin area instead.",
      );
    }

    const [user] = await tx.select().from(users).where(eq(users.email, email)).for("update");
    if (!user) {
      throw new AppError("NOT_FOUND", "No account with that email. Register it in the app first.");
    }
    if (!user.emailVerified) {
      throw new AppError("BUSINESS_RULE_VIOLATION", "Confirm the account's email first.");
    }
    if (user.status !== "active") {
      throw new AppError("BUSINESS_RULE_VIOLATION", "The account is suspended.");
    }

    await tx.update(users).set({ role: "super_admin" }).where(eq(users.id, user.id));
    await tx.insert(profiles).values({ userId: user.id }).onConflictDoNothing();
    await recordAudit(tx, {
      actor: null,
      action: "user.admin_bootstrapped",
      entityType: "user",
      entityId: user.id,
      before: { role: user.role, status: user.status },
      after: { role: "super_admin", status: user.status, via: "admin:bootstrap command" },
    });
    return { userId: user.id, email: user.email };
  });
}
