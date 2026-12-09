import { currencyCodeSchema, isoDateTimeSchema, uuidSchema } from "@repo/validation";
import { z } from "zod";
import { dataEnvelope, listEnvelope } from "../envelope";
import {
  entitlementKeySchema,
  subscriptionItemKindSchema,
  subscriptionStatusSchema,
} from "../enums";
import {
  paymentMethodSchema,
  paymentStatusSchema,
  SUBSCRIPTION_SOURCES,
} from "../entities/billing";

// /api/v1/plans, /api/v1/me/membership, /api/v1/checkout/*, /api/v1/me/payments/*,
// /api/v1/admin/{plans,addons,payments,subscriptions,reports}: plans, add-ons and payments.
// Prices are integer paise and always come from the server; clients only display them.

export const subscriptionSourceSchema = z.enum(SUBSCRIPTION_SOURCES);
export type SubscriptionSource = z.infer<typeof subscriptionSourceSchema>;

/** Smallest charge Razorpay accepts is ₹1; the cap keeps a typo from creating a huge order. */
const pricePaiseSchema = z
  .number()
  .int()
  .min(100, "At least ₹1")
  .max(100_000_000, "At most ₹10,00,000");
const codeSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_]{1,39}$/, "Lowercase letters, digits and underscores");

// ── Catalogue ────────────────────────────────────────────────────────────────

/** A base membership plan (Monthly, Quarterly, …). */
export const catalogPlanSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  description: z.string(),
  durationMonths: z.number().int(),
  pricePaise: z.number().int(),
  currency: currencyCodeSchema,
  entitlements: z.array(entitlementKeySchema),
  features: z.array(z.string()),
  highlighted: z.boolean(),
  sortOrder: z.number().int(),
});
export type CatalogPlan = z.infer<typeof catalogPlanSchema>;

/** An optional add-on bought on top of a base plan; it ends with that plan (D-06). */
export const catalogAddonSchema = z.object({
  id: uuidSchema,
  code: z.string(),
  name: z.string(),
  description: z.string(),
  entitlement: entitlementKeySchema,
  /** Price for 30 days; the server pro-rates it to the base plan's remaining days. */
  monthlyPricePaise: z.number().int(),
  currency: currencyCodeSchema,
  sortOrder: z.number().int(),
});
export type CatalogAddon = z.infer<typeof catalogAddonSchema>;

/** GET /api/v1/plans (public): active plans and add-ons, in display order. */
export const catalogSchema = z.object({
  plans: z.array(catalogPlanSchema),
  addons: z.array(catalogAddonSchema),
});
export type Catalog = z.infer<typeof catalogSchema>;

// ── Membership ───────────────────────────────────────────────────────────────

/** One access period: a base plan or an add-on, with the price paid for it. */
export const membershipItemSchema = z.object({
  id: uuidSchema,
  kind: subscriptionItemKindSchema,
  refId: uuidSchema,
  code: z.string(),
  name: z.string(),
  status: subscriptionStatusSchema,
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
  graceUntil: isoDateTimeSchema.nullable(),
  source: subscriptionSourceSchema,
  unitPricePaise: z.number().int(),
  /** Add-ons: the base plan item they extend. */
  parentItemId: uuidSchema.nullable(),
});
export type MembershipItem = z.infer<typeof membershipItemSchema>;

export const MEMBERSHIP_STATES = ["none", "active", "grace", "expired"] as const;
export const membershipStateSchema = z.enum(MEMBERSHIP_STATES);
export type MembershipState = z.infer<typeof membershipStateSchema>;

/** An add-on the student can buy now, priced for the rest of their current plan. */
export const eligibleAddonSchema = z.object({
  addon: catalogAddonSchema,
  pricePaise: z.number().int(),
  days: z.number().int(),
  endsAt: isoDateTimeSchema,
});
export type EligibleAddon = z.infer<typeof eligibleAddonSchema>;

/**
 * GET /api/v1/me/membership. Computed on the server from the database; the entitlement list is
 * for display only (every protected action re-checks on the server).
 */
export const membershipSchema = z.object({
  state: membershipStateSchema,
  /** The base plan item that grants access now (or most recently did). */
  current: membershipItemSchema.nullable(),
  /** Paid renewals that start when the current plan ends. */
  upcoming: z.array(membershipItemSchema),
  /** Add-ons attached to the current or upcoming plans. */
  addons: z.array(membershipItemSchema),
  entitlements: z.array(entitlementKeySchema),
  /** Whole days until access ends (including grace), or null without a current plan. */
  daysLeft: z.number().int().nullable(),
  /** When a plan bought now would start: now, or the end of the last paid plan (renewals stack). */
  nextPlanStartsAt: isoDateTimeSchema,
  eligibleAddons: z.array(eligibleAddonSchema),
  serverTime: isoDateTimeSchema,
});
export type Membership = z.infer<typeof membershipSchema>;

// ── Checkout ─────────────────────────────────────────────────────────────────

/** What the student wants to buy: a base plan, add-ons, or both. Never a price. */
export const checkoutRequestSchema = z
  .object({
    planId: uuidSchema.optional(),
    addonIds: z.array(uuidSchema).max(8).default([]),
  })
  .strict()
  .refine((v) => v.planId !== undefined || v.addonIds.length > 0, {
    message: "Choose a plan or an add-on",
  })
  .refine((v) => new Set(v.addonIds).size === v.addonIds.length, {
    message: "Each add-on can be chosen once",
    path: ["addonIds"],
  });
export type CheckoutRequest = z.input<typeof checkoutRequestSchema>;

export const quoteLineSchema = z.object({
  kind: subscriptionItemKindSchema,
  refId: uuidSchema,
  code: z.string(),
  name: z.string(),
  amountPaise: z.number().int(),
  /** e.g. "3 months" or "41 days, pro-rated". */
  detail: z.string(),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
});
export type QuoteLine = z.infer<typeof quoteLineSchema>;

/** POST /api/v1/checkout/quote: the server's price for a checkout request. */
export const quoteSchema = z.object({
  lines: z.array(quoteLineSchema).min(1),
  totalPaise: z.number().int(),
  currency: currencyCodeSchema,
  /** True when the plan starts after a current plan ends (an early renewal). */
  renewal: z.boolean(),
});
export type Quote = z.infer<typeof quoteSchema>;

/**
 * POST /api/v1/checkout/orders (header `Idempotency-Key`). Creates a Razorpay order for the
 * server's price. `razorpay` holds what Razorpay Checkout needs; the key id is public by design.
 */
export const checkoutOrderSchema = z.object({
  paymentId: uuidSchema,
  receiptNumber: z.string(),
  quote: quoteSchema,
  razorpay: z.object({
    keyId: z.string().regex(/^rzp_(test|live)_[A-Za-z0-9]+$/),
    orderId: z.string(),
    amountPaise: z.number().int(),
    currency: currencyCodeSchema,
    description: z.string(),
    prefill: z.object({ name: z.string(), email: z.string() }),
  }),
});
export type CheckoutOrder = z.infer<typeof checkoutOrderSchema>;

/** POST /api/v1/checkout/verify: what Razorpay Checkout returned to the browser or app. */
export const verifyPaymentRequestSchema = z
  .object({
    paymentId: uuidSchema,
    razorpayOrderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/),
    razorpayPaymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/),
    razorpaySignature: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type VerifyPaymentRequest = z.infer<typeof verifyPaymentRequestSchema>;

// ── Payments and receipts ────────────────────────────────────────────────────

export const paymentLineSchema = z.object({
  kind: subscriptionItemKindSchema,
  refId: uuidSchema,
  code: z.string(),
  name: z.string(),
  amountPaise: z.number().int(),
  detail: z.string(),
});
export type PaymentLine = z.infer<typeof paymentLineSchema>;

export const paymentSummarySchema = z.object({
  id: uuidSchema,
  receiptNumber: z.string(),
  amountPaise: z.number().int(),
  refundedPaise: z.number().int(),
  currency: currencyCodeSchema,
  status: paymentStatusSchema,
  method: paymentMethodSchema.nullable(),
  lines: z.array(paymentLineSchema),
  failureReason: z.string().nullable(),
  createdAt: isoDateTimeSchema,
  capturedAt: isoDateTimeSchema.nullable(),
});
export type PaymentSummary = z.infer<typeof paymentSummarySchema>;

/** A receipt for a captured payment. Prices include GST (D-18); no tax invoice in v1. */
export const receiptSchema = z.object({
  issuer: z.string(),
  receiptNumber: z.string(),
  issuedAt: isoDateTimeSchema,
  billedTo: z.object({ name: z.string(), email: z.string() }),
  lines: z.array(paymentLineSchema),
  totalPaise: z.number().int(),
  refundedPaise: z.number().int(),
  currency: currencyCodeSchema,
  method: paymentMethodSchema.nullable(),
  providerPaymentId: z.string().nullable(),
  /** Access the payment bought, as activated. */
  periods: z.array(
    z.object({ name: z.string(), startsAt: isoDateTimeSchema, endsAt: isoDateTimeSchema }),
  ),
  taxNote: z.string(),
});
export type Receipt = z.infer<typeof receiptSchema>;

/** GET /api/v1/me/payments/{id}: status for the checkout screen, and the receipt once paid. */
export const paymentDetailSchema = paymentSummarySchema.extend({
  receipt: receiptSchema.nullable(),
});
export type PaymentDetail = z.infer<typeof paymentDetailSchema>;

/** POST /api/v1/checkout/verify response. `pending` means Razorpay hasn't confirmed it yet. */
export const verifyPaymentResponseSchema = z.object({
  payment: paymentDetailSchema,
  membership: membershipSchema,
});
export type VerifyPaymentResponse = z.infer<typeof verifyPaymentResponseSchema>;

export const listMyPaymentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListMyPaymentsQuery = z.infer<typeof listMyPaymentsQuerySchema>;

// ── Admin: catalogue ─────────────────────────────────────────────────────────

export const adminPlanSchema = catalogPlanSchema.extend({
  active: z.boolean(),
  /** Students holding this plan now (active or in grace). */
  activeCount: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type AdminPlan = z.infer<typeof adminPlanSchema>;

const planFields = {
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(400),
  durationMonths: z.number().int().min(1).max(36),
  pricePaise: pricePaiseSchema,
  entitlements: z
    .array(entitlementKeySchema)
    .min(1)
    .max(5)
    .refine((keys) => keys.includes("live.base"), {
      message: "A base plan must include live classes (live.base)",
    })
    .refine((keys) => new Set(keys).size === keys.length, { message: "Duplicate entitlement" }),
  features: z.array(z.string().trim().min(1).max(120)).max(10),
  highlighted: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
  active: z.boolean(),
};

/** POST /api/v1/admin/plans. */
export const createPlanRequestSchema = z
  .object({
    code: codeSchema,
    ...planFields,
    description: planFields.description.default(""),
    features: planFields.features.default([]),
    highlighted: planFields.highlighted.default(false),
    sortOrder: planFields.sortOrder.default(0),
    active: planFields.active.default(true),
  })
  .strict();
export type CreatePlanRequest = z.input<typeof createPlanRequestSchema>;

/**
 * PATCH /api/v1/admin/plans/{id}. A price or duration change applies to new purchases only:
 * existing items keep the price and period they paid for. The code can't change.
 */
export const updatePlanRequestSchema = z
  .object(planFields)
  .partial()
  .extend({ reason: z.string().trim().min(3).max(500).optional() })
  .strict()
  .refine((v) => Object.keys(v).some((k) => k !== "reason"), {
    message: "Change at least one field",
  });
export type UpdatePlanRequest = z.infer<typeof updatePlanRequestSchema>;

export const adminAddonSchema = catalogAddonSchema.extend({
  active: z.boolean(),
  activeCount: z.number().int(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type AdminAddon = z.infer<typeof adminAddonSchema>;

/** Add-ons grant one entitlement on top of a base plan (never `live.base` itself). */
const addonEntitlementSchema = entitlementKeySchema.exclude(["live.base"]);

const addonFields = {
  name: z.string().trim().min(2).max(60),
  description: z.string().trim().max(400),
  monthlyPricePaise: pricePaiseSchema,
  sortOrder: z.number().int().min(0).max(1000),
  active: z.boolean(),
};

/** POST /api/v1/admin/addons. */
export const createAddonRequestSchema = z
  .object({
    code: codeSchema,
    entitlement: addonEntitlementSchema,
    ...addonFields,
    description: addonFields.description.default(""),
    sortOrder: addonFields.sortOrder.default(0),
    active: addonFields.active.default(true),
  })
  .strict();
export type CreateAddonRequest = z.input<typeof createAddonRequestSchema>;

/** PATCH /api/v1/admin/addons/{id}. The code and entitlement can't change once created. */
export const updateAddonRequestSchema = z
  .object(addonFields)
  .partial()
  .extend({ reason: z.string().trim().min(3).max(500).optional() })
  .strict()
  .refine((v) => Object.keys(v).some((k) => k !== "reason"), {
    message: "Change at least one field",
  });
export type UpdateAddonRequest = z.infer<typeof updateAddonRequestSchema>;

// ── Admin: payments ──────────────────────────────────────────────────────────

export const billingPersonSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  email: z.string(),
});
export type BillingPerson = z.infer<typeof billingPersonSchema>;

export const listAdminPaymentsQuerySchema = z.object({
  status: paymentStatusSchema.optional(),
  /** Name, email, receipt number or Razorpay order/payment id. */
  q: z.string().trim().min(1).max(100).optional(),
  studentId: uuidSchema.optional(),
  from: isoDateTimeSchema.optional(),
  to: isoDateTimeSchema.optional(),
  needsReview: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListAdminPaymentsQuery = z.input<typeof listAdminPaymentsQuerySchema>;

export const adminPaymentSchema = paymentSummarySchema.extend({
  student: billingPersonSchema,
  providerOrderId: z.string(),
  providerPaymentId: z.string().nullable(),
  /** Set when a captured payment needs an admin's attention (e.g. a refund is due). */
  reviewReason: z.string().nullable(),
});
export type AdminPayment = z.infer<typeof adminPaymentSchema>;

export const paymentEventSummarySchema = z.object({
  id: uuidSchema,
  eventType: z.string(),
  status: z.string(),
  receivedAt: isoDateTimeSchema,
  error: z.string().nullable(),
});

/** GET /api/v1/admin/payments/{id}: one payment with its webhook events and access periods. */
export const adminPaymentDetailSchema = adminPaymentSchema.extend({
  events: z.array(paymentEventSummarySchema),
  items: z.array(membershipItemSchema),
});
export type AdminPaymentDetail = z.infer<typeof adminPaymentDetailSchema>;

// ── Admin: subscriptions ─────────────────────────────────────────────────────

export const listAdminSubscriptionsQuerySchema = z.object({
  status: subscriptionStatusSchema.optional(),
  kind: subscriptionItemKindSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  studentId: uuidSchema.optional(),
  /** Only items that end within this many days from now. */
  expiringWithinDays: z.coerce.number().int().min(1).max(365).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});
export type ListAdminSubscriptionsQuery = z.input<typeof listAdminSubscriptionsQuerySchema>;

export const adminSubscriptionItemSchema = membershipItemSchema.extend({
  student: billingPersonSchema,
  subscriptionId: uuidSchema,
  createdAt: isoDateTimeSchema,
});
export type AdminSubscriptionItem = z.infer<typeof adminSubscriptionItemSchema>;

/**
 * POST /api/v1/admin/subscriptions/{itemId}/extend. Adds days to a base plan item (and the
 * add-ons that end with it). Audit logged with the reason.
 */
export const extendSubscriptionRequestSchema = z
  .object({
    days: z.number().int().min(1).max(365),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type ExtendSubscriptionRequest = z.infer<typeof extendSubscriptionRequestSchema>;

/** POST /api/v1/admin/subscriptions/grant: a complimentary plan (and add-ons). No payment. */
export const grantSubscriptionRequestSchema = z
  .object({
    studentId: uuidSchema,
    planId: uuidSchema,
    /** Defaults to the plan's duration. */
    months: z.number().int().min(1).max(36).optional(),
    addonIds: z.array(uuidSchema).max(8).default([]),
    reason: z.string().trim().min(3).max(500),
  })
  .strict();
export type GrantSubscriptionRequest = z.input<typeof grantSubscriptionRequestSchema>;

export const adminSubscriptionChangeSchema = z.object({
  items: z.array(adminSubscriptionItemSchema),
});
export type AdminSubscriptionChange = z.infer<typeof adminSubscriptionChangeSchema>;

// ── Admin: reports ───────────────────────────────────────────────────────────

/** GET /api/v1/admin/reports/subscriptions. Revenue is captured minus refunded, in paise. */
export const subscriptionReportSchema = z.object({
  generatedAt: isoDateTimeSchema,
  members: z.object({
    active: z.number().int(),
    inGrace: z.number().int(),
    expiringIn7Days: z.number().int(),
    expiringIn30Days: z.number().int(),
    lapsedLast30Days: z.number().int(),
  }),
  plans: z.array(z.object({ id: uuidSchema, name: z.string(), active: z.number().int() })),
  addons: z.array(z.object({ id: uuidSchema, name: z.string(), active: z.number().int() })),
  last30Days: z.object({
    newMembers: z.number().int(),
    renewals: z.number().int(),
    addonPurchases: z.number().int(),
    payments: z.record(paymentStatusSchema, z.number().int()),
    capturedPaise: z.number().int(),
    refundedPaise: z.number().int(),
  }),
  revenueByMonth: z.array(
    z.object({
      month: z.string().regex(/^\d{4}-\d{2}$/),
      capturedPaise: z.number().int(),
      refundedPaise: z.number().int(),
      payments: z.number().int(),
    }),
  ),
  needsReview: z.number().int(),
  currency: currencyCodeSchema,
});
export type SubscriptionReport = z.infer<typeof subscriptionReportSchema>;

// ── Webhook and cron results ─────────────────────────────────────────────────

export const billingMaintenanceResultSchema = z.object({
  movedToGrace: z.number().int(),
  expired: z.number().int(),
  reconciled: z.number().int(),
  abandoned: z.number().int(),
  /** Renewal reminders queued (7, 3 and 1 days before a plan ends). */
  reminders: z.number().int(),
});
export type BillingMaintenanceResult = z.infer<typeof billingMaintenanceResultSchema>;

// ── Envelopes ────────────────────────────────────────────────────────────────

export const catalogEnvelopeSchema = dataEnvelope(catalogSchema);
export const membershipEnvelopeSchema = dataEnvelope(membershipSchema);
export const quoteEnvelopeSchema = dataEnvelope(quoteSchema);
export const checkoutOrderEnvelopeSchema = dataEnvelope(checkoutOrderSchema);
export const verifyPaymentEnvelopeSchema = dataEnvelope(verifyPaymentResponseSchema);
export const paymentDetailEnvelopeSchema = dataEnvelope(paymentDetailSchema);
export const paymentListEnvelopeSchema = listEnvelope(paymentSummarySchema);
export const adminPlanEnvelopeSchema = dataEnvelope(adminPlanSchema);
export const adminPlanListEnvelopeSchema = dataEnvelope(z.array(adminPlanSchema));
export const adminAddonEnvelopeSchema = dataEnvelope(adminAddonSchema);
export const adminAddonListEnvelopeSchema = dataEnvelope(z.array(adminAddonSchema));
export const adminPaymentListEnvelopeSchema = listEnvelope(adminPaymentSchema);
export const adminPaymentDetailEnvelopeSchema = dataEnvelope(adminPaymentDetailSchema);
export const adminSubscriptionListEnvelopeSchema = listEnvelope(adminSubscriptionItemSchema);
export const adminSubscriptionChangeEnvelopeSchema = dataEnvelope(adminSubscriptionChangeSchema);
export const subscriptionReportEnvelopeSchema = dataEnvelope(subscriptionReportSchema);
export const billingMaintenanceEnvelopeSchema = dataEnvelope(billingMaintenanceResultSchema);
