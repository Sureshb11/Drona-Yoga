import { sql } from "drizzle-orm";
import {
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  pgSequence,
  pgTable,
  text,
  uniqueIndex,
  uuid,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { id, timestamps, tstz } from "./columns";
import {
  entitlementKeyEnum,
  paymentEventStatusEnum,
  paymentMethodEnum,
  paymentStatusEnum,
  subscriptionItemKindEnum,
  subscriptionSourceEnum,
  subscriptionStatusEnum,
} from "./enums";
import { users } from "./auth";

/** Base plans sold to students. Prices are integer paise; the server is the only price source. */
export const subscriptionPlans = pgTable(
  "subscription_plans",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    durationMonths: integer("duration_months").notNull(),
    pricePaise: integer("price_paise").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    entitlements: entitlementKeyEnum("entitlements").array().notNull(),
    features: text("features")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    active: boolean("active").notNull().default(true),
    highlighted: boolean("highlighted").notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    check("subscription_plans_price_check", sql`${t.pricePaise} > 0`),
    check("subscription_plans_duration_check", sql`${t.durationMonths} between 1 and 36`),
  ],
);

/** Add-ons (Interactive, Premium) that extend a base plan with one entitlement. */
export const subscriptionAddons = pgTable(
  "subscription_addons",
  {
    id: id(),
    code: text("code").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull().default(""),
    entitlement: entitlementKeyEnum("entitlement").notNull(),
    /** Price for a full month; shorter remainders are pro-rated by the server (D-06). */
    monthlyPricePaise: integer("monthly_price_paise").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    active: boolean("active").notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    ...timestamps,
  },
  (t) => [check("subscription_addons_price_check", sql`${t.monthlyPricePaise} > 0`)],
);

/**
 * A subscription contract: one row per checkout or grant (purchase, complimentary, admin
 * adjustment). Its items (student_subscriptions) carry the access periods. Never deleted.
 */
export const subscriptions = pgTable(
  "subscriptions",
  {
    id: id(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    source: subscriptionSourceEnum("source").notNull(),
    status: subscriptionStatusEnum("status").notNull().default("pending_payment"),
    totalPaise: integer("total_paise").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "restrict" }),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    index("subscriptions_student_idx").on(t.studentId, t.createdAt),
    check("subscriptions_total_check", sql`${t.totalPaise} >= 0`),
  ],
);

/**
 * What a student actually has access to: one item per base plan or add-on, with its own period
 * and a price snapshot. Entitlements are computed server-side from active items only.
 */
export const studentSubscriptions = pgTable(
  "student_subscriptions",
  {
    id: id(),
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "restrict" }),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    kind: subscriptionItemKindEnum("kind").notNull(),
    planId: uuid("plan_id").references(() => subscriptionPlans.id, { onDelete: "restrict" }),
    addonId: uuid("addon_id").references(() => subscriptionAddons.id, { onDelete: "restrict" }),
    /** An add-on item points at the base plan item it extends, and ends with it. */
    parentItemId: uuid("parent_item_id").references((): AnyPgColumn => studentSubscriptions.id, {
      onDelete: "restrict",
    }),
    status: subscriptionStatusEnum("status").notNull().default("pending_payment"),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    graceUntil: tstz("grace_until"),
    unitPricePaise: integer("unit_price_paise").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    cancelledAt: tstz("cancelled_at"),
    ...timestamps,
  },
  (t) => [
    index("student_subscriptions_student_status_idx").on(t.studentId, t.status, t.endsAt),
    index("student_subscriptions_subscription_idx").on(t.subscriptionId),
    check(
      "student_subscriptions_item_check",
      sql`(${t.kind} = 'plan' and ${t.planId} is not null and ${t.addonId} is null and ${t.parentItemId} is null)
        or (${t.kind} = 'addon' and ${t.addonId} is not null and ${t.planId} is null)`,
    ),
    check("student_subscriptions_period_check", sql`${t.endsAt} > ${t.startsAt}`),
    check("student_subscriptions_price_check", sql`${t.unitPricePaise} >= 0`),
  ],
);

/** Receipt numbers (RCPT-<year>-<n>): one shared sequence, so numbers never repeat. */
export const paymentReceiptSeq = pgSequence("payment_receipt_seq", { startWith: 1, increment: 1 });

/**
 * A payment attempt (one Razorpay order and its latest payment). Status changes only; rows are
 * never deleted, and a trigger (migration 0007) freezes the amount, order and line items.
 */
export const payments = pgTable(
  "payments",
  {
    id: id(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    subscriptionId: uuid("subscription_id").references(() => subscriptions.id, {
      onDelete: "restrict",
    }),
    receiptNumber: text("receipt_number").notNull().unique(),
    provider: text("provider").notNull().default("razorpay"),
    providerOrderId: text("provider_order_id").notNull().unique(),
    providerPaymentId: text("provider_payment_id").unique(),
    /** Client-supplied Idempotency-Key, so a retried checkout never creates a second order. */
    idempotencyKey: text("idempotency_key").unique(),
    amountPaise: integer("amount_paise").notNull(),
    currency: char("currency", { length: 3 }).notNull().default("INR"),
    status: paymentStatusEnum("status").notNull().default("pending"),
    method: paymentMethodEnum("method"),
    /** Snapshot of what was bought and at what price, at order time. */
    lineItems: jsonb("line_items").notNull(),
    failureReason: text("failure_reason"),
    /** Razorpay error code of the latest failed attempt (e.g. BAD_REQUEST_ERROR). */
    failureCode: text("failure_code"),
    /** Total refunded so far, from Razorpay's payment entity (partial refunds keep access). */
    refundedPaise: integer("refunded_paise").notNull().default(0),
    /** Set when a captured payment needs an admin (refund due, duplicate add-on, mismatch). */
    reviewReason: text("review_reason"),
    capturedAt: tstz("captured_at"),
    cancelledAt: tstz("cancelled_at"),
    refundedAt: tstz("refunded_at"),
    ...timestamps,
  },
  (t) => [
    index("payments_student_idx").on(t.studentId, t.createdAt),
    index("payments_status_idx").on(t.status),
    index("payments_created_idx").on(t.createdAt),
    check("payments_amount_check", sql`${t.amountPaise} > 0`),
    check(
      "payments_refunded_check",
      sql`${t.refundedPaise} >= 0 and ${t.refundedPaise} <= ${t.amountPaise}`,
    ),
  ],
);

/** Inbound provider events (webhooks). Unique per provider event id: each is processed once. */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: id(),
    provider: text("provider").notNull().default("razorpay"),
    eventId: text("event_id").notNull(),
    eventType: text("event_type").notNull(),
    paymentId: uuid("payment_id").references(() => payments.id, { onDelete: "restrict" }),
    payloadSha256: char("payload_sha256", { length: 64 }).notNull(),
    /** Redacted payload (no card or contact details). */
    payload: jsonb("payload").notNull(),
    status: paymentEventStatusEnum("status").notNull().default("received"),
    receivedAt: tstz("received_at").notNull().defaultNow(),
    processedAt: tstz("processed_at"),
    error: text("error"),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("payment_events_provider_event_key").on(t.provider, t.eventId),
    index("payment_events_payment_idx").on(t.paymentId),
  ],
);
