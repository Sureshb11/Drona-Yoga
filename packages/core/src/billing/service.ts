import type {
  BillingMaintenanceResult,
  Catalog,
  CheckoutOrder,
  EligibleAddon,
  EntitlementKey,
  ListMyPaymentsQuery,
  Membership,
  PaymentDetail,
  PaymentSummary,
  Quote,
  Receipt,
  VerifyPaymentRequest,
  VerifyPaymentResponse,
} from "@repo/contracts";
import {
  notifications,
  paymentEvents,
  payments,
  studentSubscriptions,
  subscriptionAddons,
  subscriptionPlans,
  subscriptions,
  users,
  type Database,
  type DbExecutor,
  type Transaction,
} from "@repo/db";
import { and, asc, desc, eq, gt, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import type { Actor, RequestMeta } from "../auth/context";
import { AppError, isUniqueViolation } from "../errors";
import { queueNotifications } from "../notifications/outbox";
import { recordAudit } from "../services/audit";
import { entitlementsFor } from "../services/entitlements";
import { decodeCursor, encodeCursor } from "../services/pagination";
import { consumeRateLimit } from "../services/rate-limit";
import {
  addMonths,
  addonPriceForTerm,
  daysBetween,
  DEFAULT_BILLING_RULES,
  formatMonths,
  formatReceiptNumber,
  formatRupees,
  graceUntil,
  nextPlanStart,
  proratedAddonPrice,
  type BillingRules,
} from "./pricing";
import {
  mapPaymentMethod,
  razorpayWebhookSchema,
  redactWebhook,
  sha256Hex,
  verifyPaymentSignature,
  verifyWebhookSignature,
  type RazorpayConfig,
  type RazorpayGateway,
  type RazorpayPayment,
  type RazorpayWebhook,
} from "./razorpay";
import {
  currentPlanItem,
  iso,
  loadItems,
  paidPlanEnds,
  storedLines,
  toAddon,
  toItem,
  toPaymentSummary,
  toPlan,
  type AddonRow,
  type ItemRow,
  type PaymentRow,
  type StoredLine,
} from "./shared";

export interface BillingServiceDeps {
  db: Database;
  /** Razorpay (test or live keys). Checkout and webhooks answer SERVICE_UNAVAILABLE without it. */
  razorpay?: { config: RazorpayConfig; gateway: RazorpayGateway } | null;
  /** Issuer name printed on receipts (the brand name, from configuration). */
  appName: string;
  rules?: Partial<BillingRules>;
  now?: () => Date;
}

/** The webhook's signature didn't match: the route answers 401 and nothing is recorded. */
export class RazorpayWebhookError extends Error {
  override name = "RazorpayWebhookError";
}

export interface CheckoutInput {
  planId?: string | undefined;
  addonIds: string[];
}

type SettleSource = "verify" | "webhook" | "reconcile";

/** A priced line before it is stored. `parent` is "plan" (bought together) or an item id. */
interface PricedLine {
  kind: "plan" | "addon";
  row: { id: string; code: string; name: string };
  amountPaise: number;
  detail: string;
  startsAt: Date;
  endsAt: Date;
  months: number | null;
  parent: "plan" | string | null;
}

/** Renewal reminders go out this many days before a plan ends (smallest first). */
export const RENEWAL_REMINDER_DAYS = [1, 3, 7] as const;

const CHECKOUT_LIMIT = { limit: 10, windowSeconds: 60 };
const VERIFY_LIMIT = { limit: 30, windowSeconds: 60 };
const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,100}$/;
const EVENT_ID = /^[A-Za-z0-9_.:-]{1,100}$/;
const TAX_NOTE = "Prices include applicable taxes. This is a payment receipt, not a tax invoice.";

export function requireStudent(actor: Actor): void {
  if (actor.role !== "student") {
    throw new AppError("FORBIDDEN", "Only student accounts can buy a membership.");
  }
}

/**
 * Plans, add-ons and payments (Razorpay Orders, D-43). Prices come only from the database;
 * access is granted only after Razorpay confirms a captured payment for the exact amount, through
 * the verify call, the webhook or the reconciliation job, whichever comes first (D-44).
 */
export function createBillingService(deps: BillingServiceDeps) {
  const { db } = deps;
  const clock = deps.now ?? (() => new Date());
  const rules: BillingRules = { ...DEFAULT_BILLING_RULES, ...deps.rules };

  function razorpay() {
    if (!deps.razorpay) {
      throw new AppError(
        "SERVICE_UNAVAILABLE",
        "Online payments aren't available yet. Please contact us and we'll set up your membership.",
      );
    }
    return deps.razorpay;
  }

  // ── Catalogue and membership ─────────────────────────────────────────────

  async function catalog(): Promise<Catalog> {
    const [plans, addons] = await Promise.all([
      db
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.active, true))
        .orderBy(asc(subscriptionPlans.sortOrder), asc(subscriptionPlans.pricePaise)),
      db
        .select()
        .from(subscriptionAddons)
        .where(eq(subscriptionAddons.active, true))
        .orderBy(asc(subscriptionAddons.sortOrder), asc(subscriptionAddons.monthlyPricePaise)),
    ]);
    return { plans: plans.map(toPlan), addons: addons.map(toAddon) };
  }

  /** Entitlements a base plan item carries now: its plan's, plus add-ons attached to it. */
  async function heldOnPlanItem(
    ex: DbExecutor,
    item: ItemRow,
    now: Date,
  ): Promise<Set<EntitlementKey>> {
    const [plan] = await ex
      .select({ entitlements: subscriptionPlans.entitlements })
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.id, item.planId!));
    const held = new Set<EntitlementKey>(plan?.entitlements ?? []);
    const addons = await ex
      .select({ entitlement: subscriptionAddons.entitlement })
      .from(studentSubscriptions)
      .innerJoin(subscriptionAddons, eq(subscriptionAddons.id, studentSubscriptions.addonId))
      .where(
        and(
          eq(studentSubscriptions.studentId, item.studentId),
          eq(studentSubscriptions.kind, "addon"),
          inArray(studentSubscriptions.status, ["active", "grace"]),
          gt(studentSubscriptions.endsAt, now),
          or(
            eq(studentSubscriptions.parentItemId, item.id),
            isNull(studentSubscriptions.parentItemId),
          ),
        ),
      );
    for (const a of addons) held.add(a.entitlement);
    if (held.has("classroom.premium")) held.add("classroom.interactive");
    return held;
  }

  function addonBlocker(addon: AddonRow, held: ReadonlySet<EntitlementKey>): string | null {
    if (held.has(addon.entitlement)) return `You already have ${addon.name} on this membership.`;
    return null;
  }

  async function membership(studentId: string, ex: DbExecutor = db): Promise<Membership> {
    const now = clock();
    const items = await loadItems(
      ex,
      and(
        eq(studentSubscriptions.studentId, studentId),
        inArray(studentSubscriptions.status, ["active", "grace", "expired"]),
      ),
    );
    const accessEnd = (i: ItemRow) => i.graceUntil ?? i.endsAt;
    const plans = items.filter((i) => i.kind === "plan");
    const current = plans
      .filter((i) => i.status !== "expired" && i.startsAt <= now && accessEnd(i) > now)
      .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime());
    const upcoming = plans.filter((i) => i.status === "active" && i.startsAt > now);
    const lastEnded = plans
      .filter((i) => accessEnd(i) <= now)
      .sort((a, b) => b.endsAt.getTime() - a.endsAt.getTime())[0];
    const live = new Set([...current, ...upcoming].map((i) => i.id));
    const addons = items.filter(
      (i) =>
        i.kind === "addon" &&
        i.status !== "expired" &&
        accessEnd(i) > now &&
        (i.parentItemId === null || live.has(i.parentItemId)),
    );
    const head = current[0];
    const state = head
      ? head.endsAt > now
        ? "active"
        : "grace"
      : plans.length
        ? "expired"
        : "none";
    const ends = [...current, ...upcoming].map(accessEnd);
    const lastEnd = ends.reduce<Date | null>((max, d) => (!max || d > max ? d : max), null);

    let eligibleAddons: EligibleAddon[] = [];
    if (head && state === "active") {
      const held = await heldOnPlanItem(ex, head, now);
      const days = daysBetween(now, head.endsAt);
      const active = await ex
        .select()
        .from(subscriptionAddons)
        .where(eq(subscriptionAddons.active, true))
        .orderBy(asc(subscriptionAddons.sortOrder));
      eligibleAddons = active
        .filter((a) => !addonBlocker(a, held))
        .map((a) => ({
          addon: toAddon(a),
          pricePaise: proratedAddonPrice(a.monthlyPricePaise, days, rules),
          days,
          endsAt: iso(head.endsAt),
        }));
    }

    return {
      state,
      current: head ? toItem(head) : lastEnded ? toItem(lastEnded) : null,
      upcoming: upcoming.map(toItem),
      addons: addons.map(toItem),
      entitlements: [...(await entitlementsFor(ex, studentId, now))].sort(),
      daysLeft: head && lastEnd ? daysBetween(now, lastEnd) : null,
      nextPlanStartsAt: iso(nextPlanStart(now, await paidPlanEnds(ex, studentId, now))),
      eligibleAddons,
      serverTime: iso(now),
    };
  }

  // ── Pricing ──────────────────────────────────────────────────────────────

  /** The server's price for a checkout. Throws a user-facing error when it can't be bought. */
  async function priceCheckout(
    ex: DbExecutor,
    studentId: string,
    input: CheckoutInput,
    now: Date,
  ): Promise<{ lines: PricedLine[]; renewal: boolean }> {
    const addonRows = input.addonIds.length
      ? await ex
          .select()
          .from(subscriptionAddons)
          .where(inArray(subscriptionAddons.id, input.addonIds))
          .orderBy(asc(subscriptionAddons.sortOrder))
      : [];
    if (addonRows.length !== new Set(input.addonIds).size) {
      throw new AppError("NOT_FOUND", "One of those add-ons doesn't exist.");
    }
    for (const a of addonRows) {
      if (!a.active) {
        throw new AppError("BUSINESS_RULE_VIOLATION", `${a.name} is no longer available.`);
      }
    }
    const entitlements = addonRows.map((a) => a.entitlement);
    if (
      entitlements.includes("classroom.premium") &&
      entitlements.includes("classroom.interactive")
    ) {
      throw new AppError(
        "BUSINESS_RULE_VIOLATION",
        "Premium already includes Interactive. Choose one of them.",
      );
    }

    const lines: PricedLine[] = [];
    if (input.planId) {
      const [plan] = await ex
        .select()
        .from(subscriptionPlans)
        .where(eq(subscriptionPlans.id, input.planId));
      if (!plan) throw new AppError("NOT_FOUND", "That plan doesn't exist.");
      if (!plan.active) {
        throw new AppError("BUSINESS_RULE_VIOLATION", `${plan.name} is no longer available.`);
      }
      const startsAt = nextPlanStart(now, await paidPlanEnds(ex, studentId, now));
      const endsAt = addMonths(startsAt, plan.durationMonths);
      lines.push({
        kind: "plan",
        row: plan,
        amountPaise: plan.pricePaise,
        detail: formatMonths(plan.durationMonths),
        startsAt,
        endsAt,
        months: plan.durationMonths,
        parent: null,
      });
      const included = new Set<EntitlementKey>(plan.entitlements);
      if (included.has("classroom.premium")) included.add("classroom.interactive");
      for (const a of addonRows) {
        if (included.has(a.entitlement)) {
          throw new AppError("BUSINESS_RULE_VIOLATION", `${plan.name} already includes ${a.name}.`);
        }
        lines.push({
          kind: "addon",
          row: a,
          amountPaise: addonPriceForTerm(a.monthlyPricePaise, plan.durationMonths),
          detail: `${formatMonths(plan.durationMonths)} with ${plan.name}`,
          startsAt,
          endsAt,
          months: null,
          parent: "plan",
        });
      }
      return { lines, renewal: startsAt.getTime() > now.getTime() };
    }

    // Add-ons alone extend the plan running now, and end with it (D-06).
    const current = await currentPlanItem(ex, studentId, now);
    if (!current || current.endsAt <= now) {
      throw new AppError(
        "SUBSCRIPTION_REQUIRED",
        "Add-ons need an active membership. Choose a plan first.",
      );
    }
    const held = await heldOnPlanItem(ex, current, now);
    const days = daysBetween(now, current.endsAt);
    for (const a of addonRows) {
      const blocker = addonBlocker(a, held);
      if (blocker) throw new AppError("BUSINESS_RULE_VIOLATION", blocker);
      lines.push({
        kind: "addon",
        row: a,
        amountPaise: proratedAddonPrice(a.monthlyPricePaise, days, rules),
        detail: `${days} ${days === 1 ? "day" : "days"}, pro-rated to your plan's end`,
        startsAt: now,
        endsAt: current.endsAt,
        months: null,
        parent: current.id,
      });
    }
    return { lines, renewal: false };
  }

  function toQuote(lines: PricedLine[], renewal: boolean): Quote {
    return {
      lines: lines.map((l) => ({
        kind: l.kind,
        refId: l.row.id,
        code: l.row.code,
        name: l.row.name,
        amountPaise: l.amountPaise,
        detail: l.detail,
        startsAt: iso(l.startsAt),
        endsAt: iso(l.endsAt),
      })),
      totalPaise: lines.reduce((sum, l) => sum + l.amountPaise, 0),
      currency: "INR",
      renewal,
    };
  }

  function quoteFromStored(row: PaymentRow): Quote {
    const lines = storedLines(row.lineItems);
    return {
      lines: lines.map((l) => ({
        kind: l.kind,
        refId: l.refId,
        code: l.code,
        name: l.name,
        amountPaise: l.amountPaise,
        detail: l.detail,
        startsAt: l.startsAt,
        endsAt: l.endsAt,
      })),
      totalPaise: row.amountPaise,
      currency: row.currency,
      renewal: lines.some(
        (l) => l.kind === "plan" && new Date(l.startsAt).getTime() > row.createdAt.getTime() + 1000,
      ),
    };
  }

  // ── Orders ───────────────────────────────────────────────────────────────

  function orderResponse(row: PaymentRow, actor: Actor, keyId: string): CheckoutOrder {
    const quote = quoteFromStored(row);
    return {
      paymentId: row.id,
      receiptNumber: row.receiptNumber,
      quote,
      razorpay: {
        keyId,
        orderId: row.providerOrderId,
        amountPaise: row.amountPaise,
        currency: row.currency,
        description: quote.lines.map((l) => l.name).join(" + "),
        prefill: { name: actor.name, email: actor.email },
      },
    };
  }

  async function nextReceiptNumber(now: Date): Promise<string> {
    const result = (await db.execute(
      sql`select nextval('payment_receipt_seq')::int as n`,
    )) as unknown as { rows: { n: number }[] };
    const n = Number(result.rows[0]?.n);
    if (!Number.isSafeInteger(n)) throw new Error("payment_receipt_seq returned no value");
    return formatReceiptNumber(now.getUTCFullYear(), n);
  }

  async function replayOrder(
    key: string,
    actor: Actor,
    input: CheckoutInput,
    keyId: string,
  ): Promise<CheckoutOrder | null> {
    const [existing] = await db.select().from(payments).where(eq(payments.idempotencyKey, key));
    if (!existing) return null;
    const asked = [input.planId, ...input.addonIds].filter(Boolean).sort().join(",");
    const stored = storedLines(existing.lineItems)
      .map((l) => l.refId)
      .sort()
      .join(",");
    if (asked !== stored) {
      throw new AppError(
        "CONFLICT",
        "This checkout key was already used for a different purchase. Start a new checkout.",
      );
    }
    if (existing.status !== "pending") {
      throw new AppError(
        "CONFLICT",
        "That checkout has already finished. Start a new one if you want to buy again.",
      );
    }
    return orderResponse(existing, actor, keyId);
  }

  async function createOrder(
    actor: Actor,
    input: CheckoutInput,
    idempotencyKey: string | null,
    meta: RequestMeta,
  ): Promise<CheckoutOrder> {
    requireStudent(actor);
    const { config, gateway } = razorpay();
    if (idempotencyKey !== null && !IDEMPOTENCY_KEY.test(idempotencyKey)) {
      throw new AppError("VALIDATION_FAILED", "The Idempotency-Key header is invalid.", {
        details: { "Idempotency-Key": ["8–100 letters, digits, - or _"] },
      });
    }
    const key = idempotencyKey ? `${actor.userId}:${idempotencyKey}` : null;
    if (key) {
      const replay = await replayOrder(key, actor, input, config.keyId);
      if (replay) return replay;
    }
    const now = clock();
    await consumeRateLimit(db, `checkout:${actor.userId}`, CHECKOUT_LIMIT, now);
    const priced = await priceCheckout(db, actor.userId, input, now);
    const quote = toQuote(priced.lines, priced.renewal);
    const receiptNumber = await nextReceiptNumber(now);

    let order;
    try {
      order = await gateway.createOrder({
        amountPaise: quote.totalPaise,
        currency: quote.currency,
        receipt: receiptNumber,
        notes: { receipt: receiptNumber, student_id: actor.userId },
      });
    } catch (error) {
      console.error(`[billing] order creation failed for ${receiptNumber}`, error);
      throw new AppError(
        "SERVICE_UNAVAILABLE",
        "We couldn't start the payment. Please try again in a moment.",
      );
    }
    if (order.amount !== quote.totalPaise || order.currency !== quote.currency) {
      throw new Error(`Razorpay order ${order.id} amount does not match ${receiptNumber}`);
    }

    try {
      const row = await db.transaction(async (tx) => {
        const [header] = await tx
          .insert(subscriptions)
          .values({
            studentId: actor.userId,
            source: "purchase",
            status: "pending_payment",
            totalPaise: quote.totalPaise,
            currency: quote.currency,
          })
          .returning({ id: subscriptions.id });
        let planItemId: string | null = null;
        const stored: StoredLine[] = [];
        for (const line of priced.lines) {
          const [item]: { id: string }[] = await tx
            .insert(studentSubscriptions)
            .values({
              subscriptionId: header!.id,
              studentId: actor.userId,
              kind: line.kind,
              planId: line.kind === "plan" ? line.row.id : null,
              addonId: line.kind === "addon" ? line.row.id : null,
              parentItemId: line.parent === "plan" ? planItemId : line.parent,
              status: "pending_payment",
              startsAt: line.startsAt,
              endsAt: line.endsAt,
              unitPricePaise: line.amountPaise,
              currency: quote.currency,
            })
            .returning({ id: studentSubscriptions.id });
          if (line.kind === "plan") planItemId = item!.id;
          stored.push({
            kind: line.kind,
            refId: line.row.id,
            code: line.row.code,
            name: line.row.name,
            amountPaise: line.amountPaise,
            detail: line.detail,
            itemId: item!.id,
            months: line.months,
            startsAt: iso(line.startsAt),
            endsAt: iso(line.endsAt),
          });
        }
        const [payment] = await tx
          .insert(payments)
          .values({
            studentId: actor.userId,
            subscriptionId: header!.id,
            receiptNumber,
            providerOrderId: order.id,
            idempotencyKey: key,
            amountPaise: quote.totalPaise,
            currency: quote.currency,
            status: "pending",
            lineItems: stored,
            createdAt: now,
          })
          .returning();
        await recordAudit(tx, {
          actor,
          action: "payment.order_created",
          entityType: "payment",
          entityId: payment!.id,
          after: { receiptNumber, providerOrderId: order.id, amountPaise: quote.totalPaise },
          meta,
        });
        return payment!;
      });
      return orderResponse(row, actor, config.keyId);
    } catch (error) {
      // A concurrent retry with the same key won: answer with its order (ours is never paid).
      if (key && isUniqueViolation(error)) {
        const replay = await replayOrder(key, actor, input, config.keyId);
        if (replay) return replay;
      }
      throw error;
    }
  }

  // ── Settlement (shared by verify, webhook and reconciliation) ────────────

  async function setUnpaidItems(
    tx: Transaction,
    subscriptionId: string | null,
    status: "cancelled",
  ): Promise<void> {
    if (!subscriptionId) return;
    await tx
      .update(studentSubscriptions)
      .set({ status })
      .where(
        and(
          eq(studentSubscriptions.subscriptionId, subscriptionId),
          eq(studentSubscriptions.status, "pending_payment"),
        ),
      );
    await tx
      .update(subscriptions)
      .set({ status })
      .where(
        and(eq(subscriptions.id, subscriptionId), eq(subscriptions.status, "pending_payment")),
      );
  }

  /** Grants what the payment bought. Runs once per payment, under a row lock (D-44). */
  async function activate(
    tx: Transaction,
    row: PaymentRow,
    provider: RazorpayPayment,
    source: SettleSource,
    now: Date,
  ): Promise<void> {
    // One activation at a time per student, so stacked renewals never overlap.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, row.studentId)).for("update");
    const lines = storedLines(row.lineItems);
    const review: string[] = [];
    let granted = 0;
    const planLine = lines.find((l) => l.kind === "plan");

    if (planLine) {
      const startsAt = nextPlanStart(now, await paidPlanEnds(tx, row.studentId, now));
      const endsAt = addMonths(startsAt, planLine.months ?? 1);
      const grace = graceUntil(endsAt, rules.graceDays);
      for (const line of lines) {
        await tx
          .update(studentSubscriptions)
          .set({ status: "active", startsAt, endsAt, graceUntil: grace })
          .where(eq(studentSubscriptions.id, line.itemId));
        granted++;
      }
    } else {
      for (const line of lines) {
        const [item] = await tx
          .select()
          .from(studentSubscriptions)
          .where(eq(studentSubscriptions.id, line.itemId));
        const [parent] = item?.parentItemId
          ? await tx
              .select()
              .from(studentSubscriptions)
              .where(eq(studentSubscriptions.id, item.parentItemId))
          : [];
        if (!item || !parent || parent.status !== "active" || parent.endsAt <= now) {
          review.push(
            `Refund due: the membership ${line.name} was bought for ended before the payment completed.`,
          );
          await tx
            .update(studentSubscriptions)
            .set({ status: "cancelled" })
            .where(eq(studentSubscriptions.id, line.itemId));
          continue;
        }
        const duplicate = await tx
          .select({ id: studentSubscriptions.id })
          .from(studentSubscriptions)
          .where(
            and(
              eq(studentSubscriptions.parentItemId, parent.id),
              eq(studentSubscriptions.addonId, item.addonId!),
              eq(studentSubscriptions.status, "active"),
              gt(studentSubscriptions.endsAt, now),
              ne(studentSubscriptions.id, item.id),
            ),
          )
          .limit(1);
        if (duplicate.length) {
          review.push(`Duplicate: ${line.name} was already active on this membership.`);
        }
        await tx
          .update(studentSubscriptions)
          .set({
            status: "active",
            startsAt: now,
            endsAt: parent.endsAt,
            graceUntil: parent.graceUntil,
          })
          .where(eq(studentSubscriptions.id, item.id));
        granted++;
      }
    }

    if (row.subscriptionId) {
      await tx
        .update(subscriptions)
        .set({ status: granted ? "active" : "cancelled" })
        .where(eq(subscriptions.id, row.subscriptionId));
    }
    await tx
      .update(payments)
      .set({
        status: "captured",
        providerPaymentId: provider.id,
        method: mapPaymentMethod(provider.method),
        capturedAt: now,
        failureReason: null,
        failureCode: null,
        reviewReason: review.length ? review.join(" ") : null,
      })
      .where(eq(payments.id, row.id));
    await recordAudit(tx, {
      actor: null,
      action: "payment.captured",
      entityType: "payment",
      entityId: row.id,
      after: {
        source,
        receiptNumber: row.receiptNumber,
        amountPaise: row.amountPaise,
        providerPaymentId: provider.id,
        review,
      },
    });
    await queueNotifications(tx, [
      {
        userId: row.studentId,
        category: "billing",
        title: "Payment received",
        body: granted
          ? `${formatRupees(row.amountPaise)} received (receipt ${row.receiptNumber}). Your membership is updated.`
          : `${formatRupees(row.amountPaise)} received (receipt ${row.receiptNumber}). We'll contact you about a refund.`,
        data: { paymentId: row.id },
        dedupeKey: `payment-captured:${row.id}`,
      },
    ]);
  }

  /** Records a refund. A full refund revokes what the payment bought; partial ones are flagged. */
  async function applyRefund(
    tx: Transaction,
    paymentId: string,
    amountRefunded: number,
    now: Date,
  ): Promise<void> {
    const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update");
    if (!row || (row.status !== "captured" && row.status !== "refunded")) return;
    const refunded = Math.min(amountRefunded, row.amountPaise);
    if (refunded <= row.refundedPaise) return;
    if (refunded >= row.amountPaise) {
      await tx
        .update(payments)
        .set({ status: "refunded", refundedPaise: refunded, refundedAt: now })
        .where(eq(payments.id, row.id));
      if (row.subscriptionId) {
        await tx
          .update(studentSubscriptions)
          .set({ status: "refunded" })
          .where(
            and(
              eq(studentSubscriptions.subscriptionId, row.subscriptionId),
              inArray(studentSubscriptions.status, ["active", "grace", "expired"]),
            ),
          );
        await tx
          .update(subscriptions)
          .set({ status: "refunded" })
          .where(eq(subscriptions.id, row.subscriptionId));
      }
    } else {
      const note = `Partial refund of ${formatRupees(refunded)} recorded; access unchanged.`;
      await tx
        .update(payments)
        .set({
          refundedPaise: refunded,
          reviewReason: row.reviewReason ? `${row.reviewReason} ${note}` : note,
        })
        .where(eq(payments.id, row.id));
    }
    await recordAudit(tx, {
      actor: null,
      action: refunded >= row.amountPaise ? "payment.refunded" : "payment.partially_refunded",
      entityType: "payment",
      entityId: row.id,
      before: { refundedPaise: row.refundedPaise, status: row.status },
      after: { refundedPaise: refunded },
    });
    await queueNotifications(tx, [
      {
        userId: row.studentId,
        category: "billing",
        title: "Refund recorded",
        body:
          refunded >= row.amountPaise
            ? `${formatRupees(refunded)} refunded for receipt ${row.receiptNumber}. The access it paid for has ended.`
            : `${formatRupees(refunded)} of receipt ${row.receiptNumber} refunded. Your access is unchanged.`,
        data: { paymentId: row.id },
        dedupeKey: `payment-refund:${row.id}:${refunded}`,
      },
    ]);
  }

  /**
   * Applies Razorpay's view of a payment to ours, idempotently: only a captured payment for the
   * exact order, amount and currency activates anything; failures never undo a capture.
   */
  async function applyProvider(
    tx: Transaction,
    paymentId: string,
    p: RazorpayPayment,
    source: SettleSource,
    now: Date,
  ): Promise<void> {
    const [row] = await tx.select().from(payments).where(eq(payments.id, paymentId)).for("update");
    if (!row) return;
    if (p.order_id && p.order_id !== row.providerOrderId) return;
    const unsettled =
      row.status === "pending" || row.status === "failed" || row.status === "cancelled";

    if (p.status === "captured" || p.status === "refunded") {
      if (unsettled) {
        if (p.amount !== row.amountPaise || p.currency !== row.currency) {
          await tx
            .update(payments)
            .set({
              reviewReason: `Razorpay reported ${p.amount} ${p.currency} for this order; expected ${row.amountPaise} ${row.currency}. Nothing was activated.`,
            })
            .where(eq(payments.id, row.id));
          await recordAudit(tx, {
            actor: null,
            action: "payment.amount_mismatch",
            entityType: "payment",
            entityId: row.id,
            after: { source, providerPaymentId: p.id, amount: p.amount, currency: p.currency },
          });
          return;
        }
        await activate(tx, row, p, source, now);
      }
      if (p.amount_refunded > 0) await applyRefund(tx, row.id, p.amount_refunded, now);
      return;
    }
    if (p.status === "failed") {
      if (!unsettled) return;
      await tx
        .update(payments)
        .set({
          status: "failed",
          providerPaymentId: p.id,
          method: mapPaymentMethod(p.method),
          failureReason: p.error_description?.slice(0, 500) || "The payment didn't go through.",
          failureCode: p.error_code?.slice(0, 100) ?? null,
        })
        .where(eq(payments.id, row.id));
      await setUnpaidItems(tx, row.subscriptionId, "cancelled");
      return;
    }
    // created / authorized: not money yet. Remember the attempt.
    if (row.status === "pending") {
      await tx.update(payments).set({ providerPaymentId: p.id }).where(eq(payments.id, row.id));
    }
  }

  /** Captures an authorized payment (exact amount, from our row), then applies the result. */
  async function settle(paymentId: string, provider: RazorpayPayment, source: SettleSource) {
    const { gateway } = razorpay();
    let p = provider;
    if (p.status === "authorized") {
      const [row] = await db.select().from(payments).where(eq(payments.id, paymentId));
      if (
        row &&
        row.status !== "captured" &&
        row.status !== "refunded" &&
        p.amount === row.amountPaise &&
        p.currency === row.currency
      ) {
        try {
          p = await gateway.capturePayment(p.id, row.amountPaise, row.currency);
        } catch (error) {
          console.warn(`[billing] capture of ${p.id} failed; re-reading it`, error);
          p = await gateway.fetchPayment(p.id).catch(() => p);
        }
      }
    }
    await db.transaction((tx) => applyProvider(tx, paymentId, p, source, clock()));
  }

  // ── Student: verify, cancel, history ─────────────────────────────────────

  async function ownPayment(studentId: string, paymentId: string): Promise<PaymentRow> {
    const [row] = await db
      .select()
      .from(payments)
      .where(and(eq(payments.id, paymentId), eq(payments.studentId, studentId)));
    if (!row) throw new AppError("NOT_FOUND", "We couldn't find that payment.");
    return row;
  }

  async function receiptFor(row: PaymentRow): Promise<Receipt | null> {
    if ((row.status !== "captured" && row.status !== "refunded") || !row.capturedAt) return null;
    const [student] = await db
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, row.studentId));
    const items = row.subscriptionId
      ? await loadItems(db, eq(studentSubscriptions.subscriptionId, row.subscriptionId))
      : [];
    return {
      issuer: deps.appName,
      receiptNumber: row.receiptNumber,
      issuedAt: iso(row.capturedAt),
      billedTo: { name: student?.name ?? "", email: student?.email ?? "" },
      lines: toPaymentSummary(row).lines,
      totalPaise: row.amountPaise,
      refundedPaise: row.refundedPaise,
      currency: row.currency,
      method: row.method,
      providerPaymentId: row.providerPaymentId,
      periods: items
        .filter((i) => i.status !== "cancelled" && i.status !== "pending_payment")
        .map((i) => ({ name: i.name, startsAt: iso(i.startsAt), endsAt: iso(i.endsAt) })),
      taxNote: TAX_NOTE,
    };
  }

  async function detail(row: PaymentRow): Promise<PaymentDetail> {
    return { ...toPaymentSummary(row), receipt: await receiptFor(row) };
  }

  async function verify(
    actor: Actor,
    input: VerifyPaymentRequest,
    meta: RequestMeta,
  ): Promise<VerifyPaymentResponse> {
    const { config, gateway } = razorpay();
    await consumeRateLimit(db, `verify:${actor.userId}`, VERIFY_LIMIT, clock());
    const row = await ownPayment(actor.userId, input.paymentId);
    if (input.razorpayOrderId !== row.providerOrderId) {
      throw new AppError("VALIDATION_FAILED", "This payment doesn't match the order.");
    }
    if (
      !verifyPaymentSignature(
        config.keySecret,
        row.providerOrderId,
        input.razorpayPaymentId,
        input.razorpaySignature,
      )
    ) {
      await recordAudit(db, {
        actor,
        action: "payment.signature_rejected",
        entityType: "payment",
        entityId: row.id,
        after: { razorpayPaymentId: input.razorpayPaymentId },
        meta,
      });
      throw new AppError(
        "VALIDATION_FAILED",
        "We couldn't verify this payment. If money left your account, it will be confirmed or refunded automatically.",
      );
    }
    if (row.status !== "captured" && row.status !== "refunded") {
      let provider: RazorpayPayment | null = null;
      try {
        provider = await gateway.fetchPayment(input.razorpayPaymentId);
      } catch (error) {
        // Razorpay unreachable: the webhook or the reconciliation job settles it later.
        console.warn(`[billing] could not fetch ${input.razorpayPaymentId}`, error);
      }
      if (provider) {
        if (provider.order_id !== row.providerOrderId) {
          throw new AppError("VALIDATION_FAILED", "This payment doesn't match the order.");
        }
        await settle(row.id, provider, "verify");
      }
    }
    const fresh = await ownPayment(actor.userId, row.id);
    return { payment: await detail(fresh), membership: await membership(actor.userId) };
  }

  /** The student closed checkout without paying. A capture that arrives later still wins. */
  async function cancel(
    actor: Actor,
    paymentId: string,
    meta: RequestMeta,
  ): Promise<PaymentDetail> {
    const row = await ownPayment(actor.userId, paymentId);
    if (row.status === "pending") {
      await db.transaction(async (tx) => {
        const [locked] = await tx
          .select()
          .from(payments)
          .where(eq(payments.id, row.id))
          .for("update");
        if (locked?.status !== "pending") return;
        await tx
          .update(payments)
          .set({
            status: "cancelled",
            cancelledAt: clock(),
            failureReason: "You closed the checkout before paying.",
          })
          .where(eq(payments.id, row.id));
        await setUnpaidItems(tx, row.subscriptionId, "cancelled");
        await recordAudit(tx, {
          actor,
          action: "payment.cancelled",
          entityType: "payment",
          entityId: row.id,
          meta,
        });
      });
    }
    return detail(await ownPayment(actor.userId, paymentId));
  }

  async function myPayments(
    actor: Actor,
    query: ListMyPaymentsQuery,
  ): Promise<{ data: PaymentSummary[]; nextCursor: string | null }> {
    const cursor = decodeCursor(query.cursor);
    const rows = await db
      .select()
      .from(payments)
      .where(
        and(
          eq(payments.studentId, actor.userId),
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
      data: page.map(toPaymentSummary),
      nextCursor: rows.length > query.limit && last ? encodeCursor(last) : null,
    };
  }

  // ── Webhook ──────────────────────────────────────────────────────────────

  /**
   * POST /webhooks/razorpay. The signature is checked over the exact raw body before parsing;
   * each event id is recorded once, in the same transaction as its effects (D-44).
   */
  async function handleWebhook(input: {
    body: string;
    signature: string | null;
    eventId: string | null;
  }): Promise<{ status: "processed" | "ignored" | "duplicate" }> {
    const { config } = razorpay();
    if (!verifyWebhookSignature(config.webhookSecret, input.body, input.signature)) {
      throw new RazorpayWebhookError("Invalid Razorpay webhook signature");
    }
    let event: RazorpayWebhook;
    try {
      event = razorpayWebhookSchema.parse(JSON.parse(input.body));
    } catch {
      throw new AppError("VALIDATION_FAILED", "Unrecognised webhook payload.");
    }
    const eventId =
      input.eventId && EVENT_ID.test(input.eventId)
        ? input.eventId
        : `body_${sha256Hex(input.body)}`;
    const now = clock();
    const p = event.payload.payment?.entity;
    const orderId = p?.order_id ?? event.payload.order?.entity.id ?? null;
    // Set inside the transaction; acted on after it commits.
    const followUp: { capture: RazorpayPayment | null; paymentId: string | null } = {
      capture: null,
      paymentId: null,
    };

    const status = await db.transaction(async (tx) => {
      const [row] = orderId
        ? await tx
            .select({ id: payments.id })
            .from(payments)
            .where(eq(payments.providerOrderId, orderId))
        : [];
      followUp.paymentId = row?.id ?? null;
      const [inserted] = await tx
        .insert(paymentEvents)
        .values({
          provider: "razorpay",
          eventId,
          eventType: event.event,
          paymentId: followUp.paymentId,
          payloadSha256: sha256Hex(input.body),
          payload: redactWebhook(event),
          status: "received",
          receivedAt: now,
        })
        .onConflictDoNothing({ target: [paymentEvents.provider, paymentEvents.eventId] })
        .returning({ id: paymentEvents.id });
      if (!inserted) return "duplicate" as const;

      let outcome: "processed" | "ignored" = "processed";
      let note: string | null = null;
      if (!row) {
        outcome = "ignored";
        note = orderId ? "No payment for this order." : "No order in the payload.";
      } else if (!p) {
        outcome = "ignored";
        note = "No payment in the payload.";
      } else {
        switch (event.event) {
          case "payment.captured":
          case "order.paid":
          case "payment.failed":
          case "refund.created":
          case "refund.processed":
            await applyProvider(tx, row.id, p, "webhook", now);
            break;
          case "payment.authorized":
            await applyProvider(tx, row.id, p, "webhook", now);
            followUp.capture = p;
            break;
          case "refund.failed":
            note = "Razorpay reported a failed refund; check the dashboard.";
            break;
          default:
            outcome = "ignored";
        }
      }
      await tx
        .update(paymentEvents)
        .set({ status: outcome, processedAt: now, error: note })
        .where(eq(paymentEvents.id, inserted.id));
      return outcome;
    });

    // Accounts without auto-capture: capture now (outside the transaction, after recording).
    if (followUp.capture && followUp.paymentId) {
      await settle(followUp.paymentId, followUp.capture, "webhook").catch((error: unknown) =>
        console.warn(`[billing] capture after webhook failed; reconciliation will retry`, error),
      );
    }
    return { status };
  }

  // ── Scheduled maintenance ────────────────────────────────────────────────

  /**
   * Cron: moves ended items to grace or expired (access checks already use the dates), settles
   * orders Razorpay captured but we never heard about, and closes abandoned checkouts.
   */
  async function runMaintenance(): Promise<BillingMaintenanceResult> {
    const now = clock();
    const movedToGrace = await db
      .update(studentSubscriptions)
      .set({ status: "grace" })
      .where(
        and(
          eq(studentSubscriptions.status, "active"),
          lte(studentSubscriptions.endsAt, now),
          gt(studentSubscriptions.graceUntil, now),
        ),
      )
      .returning({ id: studentSubscriptions.id });
    const expired = await db
      .update(studentSubscriptions)
      .set({ status: "expired" })
      .where(
        and(
          inArray(studentSubscriptions.status, ["active", "grace"]),
          lte(studentSubscriptions.endsAt, now),
          or(isNull(studentSubscriptions.graceUntil), lte(studentSubscriptions.graceUntil, now)),
        ),
      )
      .returning({ id: studentSubscriptions.id });
    await db
      .update(subscriptions)
      .set({ status: "expired" })
      .where(
        and(
          eq(subscriptions.status, "active"),
          sql`not exists (select 1 from student_subscriptions s where s.subscription_id = ${subscriptions.id} and s.status in ('active', 'grace'))`,
        ),
      );

    let reconciled = 0;
    if (deps.razorpay) {
      const { gateway } = deps.razorpay;
      const candidates = await db
        .select()
        .from(payments)
        .where(
          and(
            inArray(payments.status, ["pending", "failed", "cancelled"]),
            gt(
              payments.createdAt,
              new Date(now.getTime() - rules.reconcileWindowDays * 86_400_000),
            ),
            lte(payments.createdAt, new Date(now.getTime() - 5 * 60_000)),
          ),
        )
        .orderBy(asc(payments.createdAt))
        .limit(25);
      for (const row of candidates) {
        try {
          const attempts = await gateway.fetchOrderPayments(row.providerOrderId);
          const best =
            attempts.find((a) => a.status === "captured" || a.status === "refunded") ??
            attempts.find((a) => a.status === "authorized");
          if (!best) continue;
          await settle(row.id, best, "reconcile");
          const [after] = await db
            .select({ status: payments.status })
            .from(payments)
            .where(eq(payments.id, row.id));
          if (after?.status === "captured" || after?.status === "refunded") reconciled++;
        } catch (error) {
          console.warn(`[billing] reconciliation of ${row.receiptNumber} failed`, error);
        }
      }
    }

    const stale = await db
      .select({ id: payments.id, subscriptionId: payments.subscriptionId })
      .from(payments)
      .where(
        and(
          eq(payments.status, "pending"),
          lte(payments.createdAt, new Date(now.getTime() - rules.abandonAfterHours * 3_600_000)),
        ),
      )
      .limit(200);
    let abandoned = 0;
    for (const s of stale) {
      await db.transaction(async (tx) => {
        const [locked] = await tx
          .select({ status: payments.status })
          .from(payments)
          .where(eq(payments.id, s.id))
          .for("update");
        if (locked?.status !== "pending") return;
        await tx
          .update(payments)
          .set({
            status: "cancelled",
            cancelledAt: now,
            failureReason: "The checkout wasn't completed.",
          })
          .where(eq(payments.id, s.id));
        await setUnpaidItems(tx, s.subscriptionId, "cancelled");
        abandoned++;
      });
    }
    const reminders = await queueRenewalReminders(now);
    return {
      movedToGrace: movedToGrace.length,
      expired: expired.length,
      reconciled,
      abandoned,
      reminders,
    };
  }

  /**
   * Renewal reminders 7, 3 and 1 days before a plan ends, unless a renewal is already booked.
   * Each threshold is sent once per plan item (dedupe key), however often the cron runs.
   */
  async function queueRenewalReminders(now: Date): Promise<number> {
    const horizon = new Date(now.getTime() + Math.max(...RENEWAL_REMINDER_DAYS) * 86_400_000);
    const ending = await db
      .select({
        id: studentSubscriptions.id,
        studentId: studentSubscriptions.studentId,
        endsAt: studentSubscriptions.endsAt,
        name: subscriptionPlans.name,
      })
      .from(studentSubscriptions)
      .innerJoin(subscriptionPlans, eq(subscriptionPlans.id, studentSubscriptions.planId))
      .where(
        and(
          eq(studentSubscriptions.kind, "plan"),
          eq(studentSubscriptions.status, "active"),
          gt(studentSubscriptions.endsAt, now),
          lte(studentSubscriptions.endsAt, horizon),
          sql`not exists (select 1 from student_subscriptions r where r.student_id = ${studentSubscriptions.studentId} and r.kind = 'plan' and r.status in ('active', 'pending_payment') and r.starts_at >= ${studentSubscriptions.endsAt})`,
        ),
      )
      .limit(1000);
    const entries = ending.map((item) => {
      const daysLeft = Math.ceil((item.endsAt.getTime() - now.getTime()) / 86_400_000);
      const threshold = RENEWAL_REMINDER_DAYS.find((d) => daysLeft <= d) ?? daysLeft;
      return {
        userId: item.studentId,
        category: "billing" as const,
        title:
          daysLeft <= 1
            ? "Your membership ends within 24 hours"
            : `Your membership ends in ${daysLeft} days`,
        body: `Renew ${item.name} to keep your classes and batch groups without a break.`,
        dedupeKey: `renewal-reminder:${item.id}:${threshold}`,
      };
    });
    if (entries.length === 0) return 0;
    const before = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        inArray(
          notifications.dedupeKey,
          entries.map((e) => e.dedupeKey),
        ),
      );
    await queueNotifications(db, entries);
    return entries.length - (before[0]?.n ?? 0);
  }

  return {
    rules,
    catalog,
    membership: (actor: Actor) => membership(actor.userId),
    membershipFor: (studentId: string) => membership(studentId),
    quote: async (actor: Actor, input: CheckoutInput): Promise<Quote> => {
      requireStudent(actor);
      const priced = await priceCheckout(db, actor.userId, input, clock());
      return toQuote(priced.lines, priced.renewal);
    },
    createOrder,
    verify,
    cancel,
    myPayments,
    myPayment: async (actor: Actor, paymentId: string) =>
      detail(await ownPayment(actor.userId, paymentId)),
    handleWebhook,
    runMaintenance,
    /** Internal: shared with the admin service (complimentary grants price nothing). */
    priceCheckout,
  };
}

export type BillingService = ReturnType<typeof createBillingService>;
