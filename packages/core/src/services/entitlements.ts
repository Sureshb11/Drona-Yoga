import type { EntitlementKey } from "@repo/contracts";
import {
  studentSubscriptions,
  subscriptionAddons,
  subscriptionPlans,
  type DbExecutor,
} from "@repo/db";
import { and, eq, gt, inArray, isNull, lte, or, sql } from "drizzle-orm";

/**
 * Whether a student holds an active base subscription now: a plan item that is active (or in
 * grace) and current, on a plan that grants `live.base`. Always computed from the database.
 */
export async function activeBaseSubscriptionHolders(
  db: DbExecutor,
  studentIds: string[],
  now: Date = new Date(),
): Promise<Set<string>> {
  if (studentIds.length === 0) return new Set();
  const rows = await db
    .selectDistinct({ studentId: studentSubscriptions.studentId })
    .from(studentSubscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, studentSubscriptions.planId))
    .where(
      and(
        inArray(studentSubscriptions.studentId, studentIds),
        eq(studentSubscriptions.kind, "plan"),
        inArray(studentSubscriptions.status, ["active", "grace"]),
        lte(studentSubscriptions.startsAt, now),
        or(gt(studentSubscriptions.endsAt, now), gt(studentSubscriptions.graceUntil, now)),
        sql`'live.base' = any(${subscriptionPlans.entitlements})`,
      ),
    );
  return new Set(rows.map((r) => r.studentId));
}

export async function hasActiveBaseSubscription(
  db: DbExecutor,
  studentId: string,
  now: Date = new Date(),
): Promise<boolean> {
  return (await activeBaseSubscriptionHolders(db, [studentId], now)).has(studentId);
}

/**
 * Every entitlement a student holds now, from the database only: their current base plan items'
 * plan entitlements, plus current add-on items whose base plan item is also current (an add-on
 * ends with the plan it extends). `classroom.premium` implies `classroom.interactive`.
 */
export async function entitlementsFor(
  db: DbExecutor,
  studentId: string,
  now: Date = new Date(),
): Promise<Set<EntitlementKey>> {
  const current = (table: typeof studentSubscriptions) =>
    and(
      eq(table.studentId, studentId),
      inArray(table.status, ["active", "grace"]),
      lte(table.startsAt, now),
      or(gt(table.endsAt, now), gt(table.graceUntil, now)),
    );
  const plans = await db
    .select({ id: studentSubscriptions.id, entitlements: subscriptionPlans.entitlements })
    .from(studentSubscriptions)
    .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, studentSubscriptions.planId))
    .where(and(current(studentSubscriptions), eq(studentSubscriptions.kind, "plan")));
  const keys = new Set<EntitlementKey>(plans.flatMap((p) => p.entitlements));
  const planItemIds = plans.map((p) => p.id);
  // Add-ons extend a base plan: without a current `live.base` plan they grant nothing.
  if (keys.has("live.base")) {
    const addons = await db
      .select({ entitlement: subscriptionAddons.entitlement })
      .from(studentSubscriptions)
      .innerJoin(subscriptionAddons, eq(subscriptionAddons.id, studentSubscriptions.addonId))
      .where(
        and(
          current(studentSubscriptions),
          eq(studentSubscriptions.kind, "addon"),
          or(
            isNull(studentSubscriptions.parentItemId),
            inArray(studentSubscriptions.parentItemId, planItemIds),
          ),
        ),
      );
    for (const a of addons) keys.add(a.entitlement);
  }
  if (keys.has("classroom.premium")) keys.add("classroom.interactive");
  return keys;
}
