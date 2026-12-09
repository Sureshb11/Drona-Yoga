import type {
  CatalogAddon,
  CatalogPlan,
  MembershipItem,
  PaymentLine,
  PaymentSummary,
  SubscriptionItemKind,
} from "@repo/contracts";
import type { payments } from "@repo/db";
import {
  studentSubscriptions,
  subscriptionAddons,
  subscriptionPlans,
  subscriptions,
  type DbExecutor,
} from "@repo/db";
import { and, eq, gt, inArray, lte, sql, type SQL } from "drizzle-orm";

export const iso = (d: Date) => d.toISOString();

export type PlanRow = typeof subscriptionPlans.$inferSelect;
export type AddonRow = typeof subscriptionAddons.$inferSelect;
export type ItemRow = typeof studentSubscriptions.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;

/**
 * One purchased line as stored in `payments.line_items` at order time: what was bought, its
 * price and term. Activation reads the term from here, so a later catalogue edit can't change it.
 */
export interface StoredLine {
  kind: SubscriptionItemKind;
  refId: string;
  code: string;
  name: string;
  amountPaise: number;
  detail: string;
  /** The student_subscriptions row this line created. */
  itemId: string;
  /** Plans: the term in months. */
  months: number | null;
  /** Quoted period (provisional until activation). */
  startsAt: string;
  endsAt: string;
}

export function storedLines(value: unknown): StoredLine[] {
  return Array.isArray(value) ? (value as StoredLine[]) : [];
}

export function toPlan(row: PlanRow): CatalogPlan {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    durationMonths: row.durationMonths,
    pricePaise: row.pricePaise,
    currency: row.currency,
    entitlements: row.entitlements,
    features: row.features,
    highlighted: row.highlighted,
    sortOrder: row.sortOrder,
  };
}

export function toAddon(row: AddonRow): CatalogAddon {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    entitlement: row.entitlement,
    monthlyPricePaise: row.monthlyPricePaise,
    currency: row.currency,
    sortOrder: row.sortOrder,
  };
}

/** Item rows with their plan or add-on name and code, and their contract's source. */
export async function loadItems(
  db: DbExecutor,
  where: SQL | undefined,
): Promise<(ItemRow & { code: string; name: string; source: MembershipItem["source"] })[]> {
  const rows = await db
    .select({
      item: studentSubscriptions,
      planCode: subscriptionPlans.code,
      planName: subscriptionPlans.name,
      addonCode: subscriptionAddons.code,
      addonName: subscriptionAddons.name,
      source: subscriptions.source,
    })
    .from(studentSubscriptions)
    .innerJoin(subscriptions, eq(subscriptions.id, studentSubscriptions.subscriptionId))
    .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, studentSubscriptions.planId))
    .leftJoin(subscriptionAddons, eq(subscriptionAddons.id, studentSubscriptions.addonId))
    .where(where)
    .orderBy(studentSubscriptions.startsAt, studentSubscriptions.createdAt);
  return rows.map((r) => ({
    ...r.item,
    code: r.planCode ?? r.addonCode ?? "",
    name: r.planName ?? r.addonName ?? "",
    source: r.source,
  }));
}

export function toItem(row: Awaited<ReturnType<typeof loadItems>>[number]): MembershipItem {
  return {
    id: row.id,
    kind: row.kind,
    refId: (row.planId ?? row.addonId)!,
    code: row.code,
    name: row.name,
    status: row.status,
    startsAt: iso(row.startsAt),
    endsAt: iso(row.endsAt),
    graceUntil: row.graceUntil ? iso(row.graceUntil) : null,
    source: row.source,
    unitPricePaise: row.unitPricePaise,
    parentItemId: row.parentItemId,
  };
}

export function toPaymentLines(value: unknown): PaymentLine[] {
  return storedLines(value).map((l) => ({
    kind: l.kind,
    refId: l.refId,
    code: l.code,
    name: l.name,
    amountPaise: l.amountPaise,
    detail: l.detail,
  }));
}

export function toPaymentSummary(row: PaymentRow): PaymentSummary {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    amountPaise: row.amountPaise,
    refundedPaise: row.refundedPaise,
    currency: row.currency,
    status: row.status,
    method: row.method,
    lines: toPaymentLines(row.lineItems),
    failureReason: row.failureReason,
    createdAt: iso(row.createdAt),
    capturedAt: row.capturedAt ? iso(row.capturedAt) : null,
  };
}

/**
 * A student's paid base plan items that are active and not yet over at `now` (current or
 * stacked for later). Their end dates decide when a new plan starts.
 */
export async function paidPlanEnds(db: DbExecutor, studentId: string, now: Date): Promise<Date[]> {
  const rows = await db
    .select({ endsAt: studentSubscriptions.endsAt })
    .from(studentSubscriptions)
    .where(
      and(
        eq(studentSubscriptions.studentId, studentId),
        eq(studentSubscriptions.kind, "plan"),
        eq(studentSubscriptions.status, "active"),
        gt(studentSubscriptions.endsAt, now),
      ),
    );
  return rows.map((r) => r.endsAt);
}

/** The base plan item granting access now (latest end first), or undefined. */
export async function currentPlanItem(
  db: DbExecutor,
  studentId: string,
  now: Date,
): Promise<ItemRow | undefined> {
  const [row] = await db
    .select()
    .from(studentSubscriptions)
    .where(
      and(
        eq(studentSubscriptions.studentId, studentId),
        eq(studentSubscriptions.kind, "plan"),
        inArray(studentSubscriptions.status, ["active", "grace"]),
        lte(studentSubscriptions.startsAt, now),
        sql`coalesce(${studentSubscriptions.graceUntil}, ${studentSubscriptions.endsAt}) > ${now}`,
      ),
    )
    .orderBy(sql`${studentSubscriptions.endsAt} desc`)
    .limit(1);
  return row;
}
