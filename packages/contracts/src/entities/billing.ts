import {
  currencyCodeSchema,
  isoDateTimeSchema,
  minorUnitAmountSchema,
  uuidSchema,
} from "@repo/validation";
import { z } from "zod";
import { entitlementKeySchema, planKindSchema, subscriptionStatusSchema } from "../enums";

/** An admin-configured base plan or add-on. Prices are in minor units (paise). */
export const planSchema = z.object({
  id: uuidSchema,
  code: z.string().regex(/^[a-z0-9_]+$/),
  kind: planKindSchema,
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().max(400),
  durationMonths: z.number().int().min(1).max(36),
  pricePaise: minorUnitAmountSchema,
  currency: currencyCodeSchema,
  entitlements: z.array(entitlementKeySchema),
  features: z.array(z.string().trim().min(1).max(120)).max(10),
  active: z.boolean(),
  highlighted: z.boolean(),
});
export type Plan = z.infer<typeof planSchema>;

export const SUBSCRIPTION_SOURCES = ["purchase", "complimentary", "admin_adjustment"] as const;

export const subscriptionSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
  planId: uuidSchema,
  parentSubscriptionId: uuidSchema.nullable(),
  status: subscriptionStatusSchema,
  source: z.enum(SUBSCRIPTION_SOURCES),
  startsAt: isoDateTimeSchema,
  endsAt: isoDateTimeSchema,
});
export type Subscription = z.infer<typeof subscriptionSchema>;

/**
 * A payment (one Razorpay order). `pending` until Razorpay confirms it; `cancelled` when the
 * student closes checkout or abandons it. A later confirmed capture still wins over `failed` and
 * `cancelled` (UPI can complete after the window closes); `captured` only moves on to `refunded`.
 */
export const PAYMENT_STATUSES = ["pending", "captured", "failed", "cancelled", "refunded"] as const;
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const PAYMENT_METHODS = ["upi", "card", "netbanking", "wallet", "emi", "paylater"] as const;
export const paymentMethodSchema = z.enum(PAYMENT_METHODS);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const paymentSchema = z.object({
  id: uuidSchema,
  userId: uuidSchema,
  receiptNumber: z.string().regex(/^RCPT-\d{4}-\d{5}$/),
  amountPaise: minorUnitAmountSchema,
  currency: currencyCodeSchema,
  status: paymentStatusSchema,
  method: paymentMethodSchema,
  lineItems: z
    .array(z.object({ planId: uuidSchema, label: z.string(), amountPaise: minorUnitAmountSchema }))
    .min(1),
  createdAt: isoDateTimeSchema,
});
export type Payment = z.infer<typeof paymentSchema>;
