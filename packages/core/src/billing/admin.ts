import type {
  AdminAddon,
  AdminPayment,
  AdminPaymentDetail,
  AdminPlan,
  AdminSubscriptionItem,
  ExtendSubscriptionRequest,
  PaymentStatus,
  SubscriptionReport,
  UpdateAddonRequest,
  UpdatePlanRequest,
  createAddonRequestSchema,
  createPlanRequestSchema,
  grantSubscriptionRequestSchema,
  listAdminPaymentsQuerySchema,
  listAdminSubscriptionsQuerySchema,
} from "@repo/contracts";
import { PAYMENT_STATUSES } from "@repo/contracts";
import {
  paymentEvents,
  payments,
  studentSubscriptions,
  subscriptionAddons,
  subscriptionPlans,
  subscriptions,
  users,
  type Database,
} from "@repo/db";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  ilike,
  inArray,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { z } from "zod";
import type { Actor, RequestMeta } from "../auth/context";
import { AppError, isUniqueViolation } from "../errors";
import { recordAudit } from "../services/audit";
import { decodeCursor, encodeCursor, escapeLike } from "../services/pagination";
import { addMonths, graceUntil, nextPlanStart, plusDays } from "./pricing";
import type { BillingService } from "./service";
import {
  iso,
  loadItems,
  paidPlanEnds,
  toAddon,
  toItem,
  toPaymentSummary,
  toPlan,
  type PaymentRow,
} from "./shared";

type CreatePlan = z.output<typeof createPlanRequestSchema>;
type CreateAddon = z.output<typeof createAddonRequestSchema>;
type ListPayments = z.output<typeof listAdminPaymentsQuerySchema>;
type ListSubscriptions = z.output<typeof listAdminSubscriptionsQuerySchema>;
type Grant = z.output<typeof grantSubscriptionRequestSchema>;

const DAY = 86_400_000;

/** Fields an admin edit may change, compared for the audit log. */
function changes<T extends Record<string, unknown>>(before: T, patch: Partial<T>) {
  const b: Record<string, unknown> = {};
  const a: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    if (JSON.stringify(before[key]) !== JSON.stringify(value)) {
      b[key] = before[key];
      a[key] = value;
    }
  }
  return { before: b, after: a, changed: Object.keys(a).length > 0 };
}

/**
 * Admin billing: catalogue (plans and add-ons), payment history, subscriptions (extensions and
 * complimentary grants, audit logged with a reason) and the subscription report. Callers hold
 * `plans.manage`, `payments.read_all`, `subscriptions.manage` or `reports.read` (route level).
 */
export function createBillingAdminService(deps: {
  db: Database;
  billing: BillingService;
  now?: () => Date;
}) {
  const { db, billing } = deps;
  const clock = deps.now ?? (() => new Date());

  /** A timestamp parameter for raw SQL (an ISO string cast explicitly, same on every driver). */
  const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

  /** Students holding this plan or add-on now (any active or in-grace item). */
  const holders = (
    column: "plan_id" | "addon_id",
    table: "subscription_plans" | "subscription_addons",
    now: Date,
  ) =>
    sql<number>`(select count(distinct s.student_id)::int from student_subscriptions s where s.${sql.raw(column)} = ${sql.raw(`"${table}"."id"`)} and s.status in ('active', 'grace') and s.starts_at <= ${ts(now)} and coalesce(s.grace_until, s.ends_at) > ${ts(now)})`;

  // ── Plans ────────────────────────────────────────────────────────────────

  async function listPlans(): Promise<AdminPlan[]> {
    const now = clock();
    const rows = await db
      .select({
        plan: subscriptionPlans,
        activeCount: holders("plan_id", "subscription_plans", now),
      })
      .from(subscriptionPlans)
      .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.pricePaise));
    return rows.map((r) => ({
      ...toPlan(r.plan),
      active: r.plan.active,
      activeCount: Number(r.activeCount),
      createdAt: iso(r.plan.createdAt),
      updatedAt: iso(r.plan.updatedAt),
    }));
  }

  async function getPlan(id: string): Promise<AdminPlan> {
    const plan = (await listPlans()).find((p) => p.id === id);
    if (!plan) throw new AppError("NOT_FOUND", "That plan doesn't exist.");
    return plan;
  }

  async function createPlan(actor: Actor, body: CreatePlan, meta: RequestMeta): Promise<AdminPlan> {
    try {
      const id = await db.transaction(async (tx) => {
        const [row] = await tx.insert(subscriptionPlans).values(body).returning();
        await recordAudit(tx, {
          actor,
          action: "plan.created",
          entityType: "subscription_plan",
          entityId: row!.id,
          after: body,
          meta,
        });
        return row!.id;
      });
      return getPlan(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError("CONFLICT", "A plan with that code already exists.", {
          details: { code: ["Already in use"] },
        });
      }
      throw error;
    }
  }

  /** Price and duration changes apply to new purchases; existing items keep what they paid. */
  async function updatePlan(
    actor: Actor,
    id: string,
    body: UpdatePlanRequest,
    meta: RequestMeta,
  ): Promise<AdminPlan> {
    const { reason, ...patch } = body;
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, id))
        .for("update");
      if (!current) throw new AppError("NOT_FOUND", "That plan doesn't exist.");
      const diff = changes(current as unknown as Record<string, unknown>, patch);
      if (!diff.changed) return;
      await tx.update(subscriptionPlans).set(patch).where(eq(subscriptionPlans.id, id));
      await recordAudit(tx, {
        actor,
        action: "pricePaise" in diff.after ? "plan.price_changed" : "plan.updated",
        entityType: "subscription_plan",
        entityId: id,
        before: diff.before,
        after: { ...diff.after, reason: reason ?? null },
        meta,
      });
    });
    return getPlan(id);
  }

  // ── Add-ons ──────────────────────────────────────────────────────────────

  async function listAddons(): Promise<AdminAddon[]> {
    const now = clock();
    const rows = await db
      .select({
        addon: subscriptionAddons,
        activeCount: holders("addon_id", "subscription_addons", now),
      })
      .from(subscriptionAddons)
      .orderBy(asc(subscriptionAddons.sortOrder), asc(subscriptionAddons.monthlyPricePaise));
    return rows.map((r) => ({
      ...toAddon(r.addon),
      active: r.addon.active,
      activeCount: Number(r.activeCount),
      createdAt: iso(r.addon.createdAt),
      updatedAt: iso(r.addon.updatedAt),
    }));
  }

  async function getAddon(id: string): Promise<AdminAddon> {
    const addon = (await listAddons()).find((a) => a.id === id);
    if (!addon) throw new AppError("NOT_FOUND", "That add-on doesn't exist.");
    return addon;
  }

  async function createAddon(
    actor: Actor,
    body: CreateAddon,
    meta: RequestMeta,
  ): Promise<AdminAddon> {
    try {
      const id = await db.transaction(async (tx) => {
        const [row] = await tx.insert(subscriptionAddons).values(body).returning();
        await recordAudit(tx, {
          actor,
          action: "addon.created",
          entityType: "subscription_addon",
          entityId: row!.id,
          after: body,
          meta,
        });
        return row!.id;
      });
      return getAddon(id);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new AppError("CONFLICT", "An add-on with that code already exists.", {
          details: { code: ["Already in use"] },
        });
      }
      throw error;
    }
  }

  async function updateAddon(
    actor: Actor,
    id: string,
    body: UpdateAddonRequest,
    meta: RequestMeta,
  ): Promise<AdminAddon> {
    const { reason, ...patch } = body;
    await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(subscriptionAddons)
        .where(eq(subscriptionAddons.id, id))
        .for("update");
      if (!current) throw new AppError("NOT_FOUND", "That add-on doesn't exist.");
      const diff = changes(current as unknown as Record<string, unknown>, patch);
      if (!diff.changed) return;
      await tx.update(subscriptionAddons).set(patch).where(eq(subscriptionAddons.id, id));
      await recordAudit(tx, {
        actor,
        action: "monthlyPricePaise" in diff.after ? "addon.price_changed" : "addon.updated",
        entityType: "subscription_addon",
        entityId: id,
        before: diff.before,
        after: { ...diff.after, reason: reason ?? null },
        meta,
      });
    });
    return getAddon(id);
  }

  // ── Payments ─────────────────────────────────────────────────────────────

  function toAdminPayment(
    row: PaymentRow,
    student: { id: string; name: string; email: string },
  ): AdminPayment {
    return {
      ...toPaymentSummary(row),
      student,
      providerOrderId: row.providerOrderId,
      providerPaymentId: row.providerPaymentId,
      reviewReason: row.reviewReason,
    };
  }

  async function listPayments(
    query: ListPayments,
  ): Promise<{ data: AdminPayment[]; nextCursor: string | null }> {
    const cursor = decodeCursor(query.cursor);
    const q = query.q ? `%${escapeLike(query.q)}%` : null;
    const rows = await db
      .select({
        payment: payments,
        student: { id: users.id, name: users.name, email: users.email },
      })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.studentId))
      .where(
        and(
          query.status ? eq(payments.status, query.status) : undefined,
          query.studentId ? eq(payments.studentId, query.studentId) : undefined,
          query.from ? gte(payments.createdAt, new Date(query.from)) : undefined,
          query.to ? lt(payments.createdAt, new Date(query.to)) : undefined,
          query.needsReview === true ? sql`${payments.reviewReason} is not null` : undefined,
          q
            ? or(
                ilike(users.name, q),
                ilike(users.email, q),
                ilike(payments.receiptNumber, q),
                ilike(payments.providerOrderId, q),
                ilike(payments.providerPaymentId, q),
              )
            : undefined,
          cursor
            ? or(
                lt(payments.createdAt, cursor.createdAt),
                and(eq(payments.createdAt, cursor.createdAt), lt(payments.id, cursor.id)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(payments.createdAt), desc(payments.id))
      .limit(query.limit + 1);
    const page = rows.slice(0, query.limit);
    const last = page[page.length - 1];
    return {
      data: page.map((r) => toAdminPayment(r.payment, r.student)),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last.payment) : null,
    };
  }

  async function getPayment(id: string): Promise<AdminPaymentDetail> {
    const [row] = await db
      .select({
        payment: payments,
        student: { id: users.id, name: users.name, email: users.email },
      })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.studentId))
      .where(eq(payments.id, id));
    if (!row) throw new AppError("NOT_FOUND", "That payment doesn't exist.");
    const events = await db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.paymentId, id))
      .orderBy(asc(paymentEvents.receivedAt));
    const items = row.payment.subscriptionId
      ? await loadItems(db, eq(studentSubscriptions.subscriptionId, row.payment.subscriptionId))
      : [];
    return {
      ...toAdminPayment(row.payment, row.student),
      events: events.map((e) => ({
        id: e.id,
        eventType: e.eventType,
        status: e.status,
        receivedAt: iso(e.receivedAt),
        error: e.error,
      })),
      items: items.map(toItem),
    };
  }

  // ── Subscriptions ────────────────────────────────────────────────────────

  async function itemsWithStudents(where: SQL | undefined, limit: number) {
    const items = await loadItems(db, where);
    const studentIds = [...new Set(items.map((i) => i.studentId))];
    const people = studentIds.length
      ? await db
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .where(inArray(users.id, studentIds))
      : [];
    const byId = new Map(people.map((p) => [p.id, p]));
    return items.slice(0, limit).map((i): AdminSubscriptionItem => ({
      ...toItem(i),
      student: byId.get(i.studentId) ?? { id: i.studentId, name: "", email: "" },
      subscriptionId: i.subscriptionId,
      createdAt: iso(i.createdAt),
    }));
  }

  async function listSubscriptions(
    query: ListSubscriptions,
  ): Promise<{ data: AdminSubscriptionItem[]; nextCursor: string | null }> {
    const now = clock();
    const cursor = decodeCursor(query.cursor);
    const q = query.q ? `%${escapeLike(query.q)}%` : null;
    // Keyset over (created_at desc, id desc); search matches the student or the plan/add-on name.
    const ids = await db
      .select({ id: studentSubscriptions.id, createdAt: studentSubscriptions.createdAt })
      .from(studentSubscriptions)
      .innerJoin(users, eq(users.id, studentSubscriptions.studentId))
      .leftJoin(subscriptionPlans, eq(subscriptionPlans.id, studentSubscriptions.planId))
      .leftJoin(subscriptionAddons, eq(subscriptionAddons.id, studentSubscriptions.addonId))
      .where(
        and(
          query.status ? eq(studentSubscriptions.status, query.status) : undefined,
          query.kind ? eq(studentSubscriptions.kind, query.kind) : undefined,
          query.studentId ? eq(studentSubscriptions.studentId, query.studentId) : undefined,
          query.expiringWithinDays
            ? and(
                eq(studentSubscriptions.status, "active"),
                gt(studentSubscriptions.endsAt, now),
                lte(
                  studentSubscriptions.endsAt,
                  new Date(now.getTime() + query.expiringWithinDays * DAY),
                ),
              )
            : undefined,
          q
            ? or(
                ilike(users.name, q),
                ilike(users.email, q),
                ilike(subscriptionPlans.name, q),
                ilike(subscriptionAddons.name, q),
              )
            : undefined,
          cursor
            ? or(
                lt(studentSubscriptions.createdAt, cursor.createdAt),
                and(
                  eq(studentSubscriptions.createdAt, cursor.createdAt),
                  lt(studentSubscriptions.id, cursor.id),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(desc(studentSubscriptions.createdAt), desc(studentSubscriptions.id))
      .limit(query.limit + 1);
    const page = ids.slice(0, query.limit);
    const order = new Map(page.map((r, i) => [r.id, i]));
    const rows = page.length
      ? await itemsWithStudents(
          inArray(
            studentSubscriptions.id,
            page.map((r) => r.id),
          ),
          query.limit,
        )
      : [];
    rows.sort((a, b) => order.get(a.id)! - order.get(b.id)!);
    const last = page[page.length - 1];
    return {
      data: rows,
      nextCursor: ids.length > query.limit && last ? encodeCursor(last) : null,
    };
  }

  /**
   * Adds days to a base plan item. Add-ons that end with it move too, and so do renewals stacked
   * after it, so the extra days are never swallowed by an overlap. Audit logged with the reason.
   */
  async function extend(
    actor: Actor,
    itemId: string,
    body: ExtendSubscriptionRequest,
    meta: RequestMeta,
  ): Promise<AdminSubscriptionItem[]> {
    const now = clock();
    const changed = await db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(studentSubscriptions)
        .where(eq(studentSubscriptions.id, itemId))
        .for("update");
      if (!item) throw new AppError("NOT_FOUND", "That subscription doesn't exist.");
      await tx
        .select({ id: users.id })
        .from(users)
        .where(eq(users.id, item.studentId))
        .for("update");
      if (item.kind !== "plan") {
        throw new AppError(
          "BUSINESS_RULE_VIOLATION",
          "Extend the base plan; its add-ons are extended with it.",
        );
      }
      if (!["active", "grace", "expired"].includes(item.status)) {
        throw new AppError(
          "BUSINESS_RULE_VIOLATION",
          `A ${item.status.replace("_", " ")} subscription can't be extended.`,
        );
      }
      const newEnd = plusDays(item.endsAt, body.days);
      if (newEnd <= now) {
        throw new AppError(
          "BUSINESS_RULE_VIOLATION",
          "That still ends in the past. Grant a complimentary plan instead.",
        );
      }
      const shiftMs = body.days * DAY;
      const grace = graceUntil(newEnd, billing.rules.graceDays);
      const touched: string[] = [item.id];
      await tx
        .update(studentSubscriptions)
        .set({ endsAt: newEnd, graceUntil: grace, status: "active" })
        .where(eq(studentSubscriptions.id, item.id));
      // Add-ons that ended with this plan end with it again.
      const addons = await tx
        .update(studentSubscriptions)
        .set({ endsAt: newEnd, graceUntil: grace, status: "active" })
        .where(
          and(
            eq(studentSubscriptions.parentItemId, item.id),
            inArray(studentSubscriptions.status, ["active", "grace", "expired"]),
            eq(studentSubscriptions.endsAt, item.endsAt),
          ),
        )
        .returning({ id: studentSubscriptions.id });
      touched.push(...addons.map((a) => a.id));
      // Renewals already stacked after this plan start later by the same number of days.
      const stacked = await tx
        .select()
        .from(studentSubscriptions)
        .where(
          and(
            eq(studentSubscriptions.studentId, item.studentId),
            eq(studentSubscriptions.status, "active"),
            gte(studentSubscriptions.startsAt, item.endsAt),
            sql`${studentSubscriptions.id} <> ${item.id}`,
          ),
        );
      for (const s of stacked) {
        if (s.parentItemId === item.id) continue;
        const endsAt = new Date(s.endsAt.getTime() + shiftMs);
        await tx
          .update(studentSubscriptions)
          .set({
            startsAt: new Date(s.startsAt.getTime() + shiftMs),
            endsAt,
            graceUntil: s.graceUntil ? new Date(s.graceUntil.getTime() + shiftMs) : null,
          })
          .where(eq(studentSubscriptions.id, s.id));
        touched.push(s.id);
      }
      await tx
        .update(subscriptions)
        .set({ status: "active" })
        .where(
          and(
            eq(subscriptions.id, item.subscriptionId),
            inArray(subscriptions.status, ["expired"]),
          ),
        );
      await recordAudit(tx, {
        actor,
        action: "subscription.extended",
        entityType: "student_subscription",
        entityId: item.id,
        before: { endsAt: iso(item.endsAt), status: item.status },
        after: {
          endsAt: iso(newEnd),
          days: body.days,
          reason: body.reason,
          studentId: item.studentId,
          alsoMoved: touched.slice(1),
        },
        meta,
      });
      return touched;
    });
    return itemsWithStudents(inArray(studentSubscriptions.id, changed), changed.length);
  }

  /** A complimentary plan (and add-ons) with no payment. Stacks like a purchase. Audit logged. */
  async function grant(
    actor: Actor,
    body: Grant,
    meta: RequestMeta,
  ): Promise<AdminSubscriptionItem[]> {
    const now = clock();
    const ids = await db.transaction(async (tx) => {
      const [student] = await tx
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(eq(users.id, body.studentId))
        .for("update");
      if (!student || student.role !== "student") {
        throw new AppError("NOT_FOUND", "That student doesn't exist.");
      }
      const [plan] = await tx
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, body.planId));
      if (!plan) throw new AppError("NOT_FOUND", "That plan doesn't exist.");
      const addons = body.addonIds.length
        ? await tx
            .select()
            .from(subscriptionAddons)
            .where(inArray(subscriptionAddons.id, body.addonIds))
        : [];
      if (addons.length !== new Set(body.addonIds).size) {
        throw new AppError("NOT_FOUND", "One of those add-ons doesn't exist.");
      }
      for (const a of addons) {
        if (plan.entitlements.includes(a.entitlement)) {
          throw new AppError("BUSINESS_RULE_VIOLATION", `${plan.name} already includes ${a.name}.`);
        }
      }
      const months = body.months ?? plan.durationMonths;
      const startsAt = nextPlanStart(now, await paidPlanEnds(tx, body.studentId, now));
      const endsAt = addMonths(startsAt, months);
      const grace = graceUntil(endsAt, billing.rules.graceDays);
      const [header] = await tx
        .insert(subscriptions)
        .values({
          studentId: body.studentId,
          source: "complimentary",
          status: "active",
          totalPaise: 0,
          createdBy: actor.userId,
          note: body.reason,
        })
        .returning({ id: subscriptions.id });
      const [planItem] = await tx
        .insert(studentSubscriptions)
        .values({
          subscriptionId: header!.id,
          studentId: body.studentId,
          kind: "plan",
          planId: plan.id,
          status: "active",
          startsAt,
          endsAt,
          graceUntil: grace,
          unitPricePaise: 0,
        })
        .returning({ id: studentSubscriptions.id });
      const created = [planItem!.id];
      for (const a of addons) {
        const [item] = await tx
          .insert(studentSubscriptions)
          .values({
            subscriptionId: header!.id,
            studentId: body.studentId,
            kind: "addon",
            addonId: a.id,
            parentItemId: planItem!.id,
            status: "active",
            startsAt,
            endsAt,
            graceUntil: grace,
            unitPricePaise: 0,
          })
          .returning({ id: studentSubscriptions.id });
        created.push(item!.id);
      }
      await recordAudit(tx, {
        actor,
        action: "subscription.granted",
        entityType: "subscription",
        entityId: header!.id,
        after: {
          studentId: body.studentId,
          plan: plan.code,
          addons: addons.map((a) => a.code),
          months,
          startsAt: iso(startsAt),
          endsAt: iso(endsAt),
          reason: body.reason,
        },
        meta,
      });
      return created;
    });
    return itemsWithStudents(inArray(studentSubscriptions.id, ids), ids.length);
  }

  // ── Report ───────────────────────────────────────────────────────────────

  async function report(): Promise<SubscriptionReport> {
    const now = clock();
    const in7 = new Date(now.getTime() + 7 * DAY);
    const in30 = new Date(now.getTime() + 30 * DAY);
    const ago30 = new Date(now.getTime() - 30 * DAY);
    const current = sql`s.status in ('active', 'grace') and s.starts_at <= ${ts(now)} and coalesce(s.grace_until, s.ends_at) > ${ts(now)}`;
    const rows = async <T>(query: SQL) =>
      ((await db.execute(query)) as unknown as { rows: T[] }).rows;

    const [members] = await rows<{
      active: number;
      in_grace: number;
      exp7: number;
      exp30: number;
      lapsed: number;
    }>(sql`
      with plan_items as (select * from student_subscriptions s where s.kind = 'plan'),
      cur as (select s.student_id, max(coalesce(s.grace_until, s.ends_at)) as access_end,
                     bool_or(s.ends_at > ${ts(now)}) as paid_now
              from plan_items s where ${current} group by s.student_id),
      upcoming as (select distinct s.student_id from plan_items s where s.status = 'active' and s.starts_at > ${ts(now)})
      select
        (select count(*)::int from cur where paid_now) as active,
        (select count(*)::int from cur where not paid_now) as in_grace,
        (select count(*)::int from cur where access_end <= ${ts(in7)} and student_id not in (select student_id from upcoming)) as exp7,
        (select count(*)::int from cur where access_end <= ${ts(in30)} and student_id not in (select student_id from upcoming)) as exp30,
        (select count(distinct s.student_id)::int from plan_items s
           where s.status in ('active', 'grace', 'expired')
             and coalesce(s.grace_until, s.ends_at) > ${ts(ago30)} and coalesce(s.grace_until, s.ends_at) <= ${ts(now)}
             and s.student_id not in (select student_id from cur)) as lapsed
    `);
    const planCounts = await rows<{ id: string; name: string; active: number }>(sql`
      select p.id, p.name, (select count(distinct s.student_id)::int from student_subscriptions s
        where s.plan_id = p.id and ${current}) as active
      from subscription_plans p order by p.sort_order, p.price_paise`);
    const addonCounts = await rows<{ id: string; name: string; active: number }>(sql`
      select a.id, a.name, (select count(distinct s.student_id)::int from student_subscriptions s
        where s.addon_id = a.id and ${current}) as active
      from subscription_addons a order by a.sort_order, a.monthly_price_paise`);
    const [recent] = await rows<{
      new_members: number;
      renewals: number;
      addon_purchases: number;
      captured: number;
      refunded: number;
    }>(sql`
      with paid as (
        select p.*, exists (select 1 from jsonb_array_elements(p.line_items) l where l->>'kind' = 'plan') as has_plan
        from payments p where p.status in ('captured', 'refunded') and p.captured_at > ${ts(ago30)}
      )
      select
        (select count(*)::int from paid where has_plan and not exists (
           select 1 from payments e where e.student_id = paid.student_id and e.status in ('captured', 'refunded')
             and e.captured_at < paid.captured_at)) as new_members,
        (select count(*)::int from paid where has_plan and exists (
           select 1 from payments e where e.student_id = paid.student_id and e.status in ('captured', 'refunded')
             and e.captured_at < paid.captured_at)) as renewals,
        (select count(*)::int from paid where not has_plan) as addon_purchases,
        (select coalesce(sum(amount_paise), 0)::int from paid) as captured,
        (select coalesce(sum(refunded_paise), 0)::int from paid) as refunded
    `);
    const statusRows = await rows<{ status: PaymentStatus; n: number }>(sql`
      select status, count(*)::int as n from payments where created_at > ${ts(ago30)} group by status`);
    const paymentsByStatus = Object.fromEntries(PAYMENT_STATUSES.map((s) => [s, 0])) as Record<
      PaymentStatus,
      number
    >;
    for (const r of statusRows) paymentsByStatus[r.status] = Number(r.n);

    // Revenue by month (UTC) for the last 12 months, oldest first, including empty months.
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
    const monthly = await rows<{
      month: string;
      captured: number;
      refunded: number;
      n: number;
    }>(sql`
      select to_char(date_trunc('month', captured_at at time zone 'UTC'), 'YYYY-MM') as month,
             coalesce(sum(amount_paise), 0)::int as captured, coalesce(sum(refunded_paise), 0)::int as refunded,
             count(*)::int as n
      from payments where status in ('captured', 'refunded') and captured_at >= ${ts(start)}
      group by 1 order by 1`);
    const byMonth = new Map(monthly.map((m) => [m.month, m]));
    const revenueByMonth = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
      const m = byMonth.get(key);
      return {
        month: key,
        capturedPaise: Number(m?.captured ?? 0),
        refundedPaise: Number(m?.refunded ?? 0),
        payments: Number(m?.n ?? 0),
      };
    });
    const [review] = await rows<{ n: number }>(
      sql`select count(*)::int as n from payments where review_reason is not null`,
    );

    return {
      generatedAt: iso(now),
      members: {
        active: Number(members?.active ?? 0),
        inGrace: Number(members?.in_grace ?? 0),
        expiringIn7Days: Number(members?.exp7 ?? 0),
        expiringIn30Days: Number(members?.exp30 ?? 0),
        lapsedLast30Days: Number(members?.lapsed ?? 0),
      },
      plans: planCounts.map((p) => ({ id: p.id, name: p.name, active: Number(p.active) })),
      addons: addonCounts.map((a) => ({ id: a.id, name: a.name, active: Number(a.active) })),
      last30Days: {
        newMembers: Number(recent?.new_members ?? 0),
        renewals: Number(recent?.renewals ?? 0),
        addonPurchases: Number(recent?.addon_purchases ?? 0),
        payments: paymentsByStatus,
        capturedPaise: Number(recent?.captured ?? 0),
        refundedPaise: Number(recent?.refunded ?? 0),
      },
      revenueByMonth,
      needsReview: Number(review?.n ?? 0),
      currency: "INR",
    };
  }

  return {
    listPlans,
    createPlan,
    updatePlan,
    listAddons,
    createAddon,
    updateAddon,
    listPayments,
    getPayment,
    listSubscriptions,
    extend,
    grant,
    report,
    /** A student's membership as they see it (admin student view). */
    membershipFor: billing.membershipFor,
  };
}

export type BillingAdminService = ReturnType<typeof createBillingAdminService>;
