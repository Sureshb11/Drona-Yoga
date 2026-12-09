import {
  auditLogs,
  notifications,
  paymentEvents,
  payments,
  studentSubscriptions,
  users,
} from "@repo/db";
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "../auth/context";
import { isAppError } from "../errors";
import { seedEmail } from "../seed/development";
import { entitlementsFor } from "../services/entitlements";
import { createFakeRazorpay, type FakeRazorpay } from "../testing/fake-razorpay";
import { createSeededTestCore, createSignedInUser, meta } from "../testing/harness";
import { addMonths, proratedAddonPrice, DEFAULT_BILLING_RULES } from "./pricing";
import { signRazorpay } from "./razorpay";
import { RazorpayWebhookError, type CheckoutInput } from "./service";

// Billing against a migrated database with the development seed and an in-memory Razorpay that
// signs like the real one. Seeded students: Ananya (Quarterly), Rahul (Monthly + Interactive),
// Kavya (Half-yearly + Premium), Vikram (expired Monthly), Sneha (Quarterly + Interactive),
// Imran (no plan).

type Seeded = Awaited<ReturnType<typeof createSeededTestCore>>;
let t: Seeded;
let rz: FakeRazorpay;
let clock: Date;
let catalog: Awaited<ReturnType<Seeded["core"]["billing"]["catalog"]>>;
let studentCounter = 0;

const DAY = 86_400_000;
const plan = (code: string) => catalog.plans.find((p) => p.code === code)!;
const addon = (code: string) => catalog.addons.find((a) => a.code === code)!;

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return "OK";
  } catch (error) {
    if (isAppError(error)) return error.code;
    if (error instanceof RazorpayWebhookError) return "BAD_SIGNATURE";
    throw error;
  }
}

/** A brand-new student with no plan (isolated from the seed). */
async function newStudent(): Promise<Actor> {
  const { actor } = await createSignedInUser(t.core, `buyer${++studentCounter}@example.com`);
  return actor;
}

async function order(actor: Actor, input: CheckoutInput, key: string | null = null) {
  return t.core.billing.createOrder(actor, input, key, meta());
}

/** Order → Checkout → verify, as the web and mobile clients do it. */
async function buy(
  actor: Actor,
  input: CheckoutInput,
  options: Parameters<FakeRazorpay["pay"]>[1] = {},
) {
  const o = await order(actor, input);
  const attempt = rz.pay(o.razorpay.orderId, options);
  const result = await t.core.billing.verify(
    actor,
    { paymentId: o.paymentId, ...attempt.checkout },
    meta(),
  );
  return { order: o, attempt, result };
}

async function deliver(
  event: string,
  payment: Parameters<FakeRazorpay["webhook"]>[1],
  eventId?: string,
) {
  const w = rz.webhook(event, payment, { eventId });
  return t.core.billing.handleWebhook({ body: w.body, signature: w.signature, eventId: w.eventId });
}

async function ents(actor: Actor) {
  return [...(await entitlementsFor(t.core.db, actor.userId, clock))].sort();
}

async function paymentRow(id: string) {
  const [row] = await t.core.db.select().from(payments).where(eq(payments.id, id));
  return row!;
}

beforeAll(async () => {
  clock = new Date();
  rz = createFakeRazorpay();
  t = await createSeededTestCore({
    razorpay: { config: rz.config, gateway: rz.gateway },
    now: () => clock,
  });
  catalog = await t.core.billing.catalog();
});

// Each test runs a minute later, so per-minute rate limits never carry over between tests.
beforeEach(() => {
  clock = new Date(clock.getTime() + 61_000);
});

describe("catalogue and membership", () => {
  it("lists active plans and add-ons in order, with server prices", async () => {
    expect(catalog.plans.map((p) => p.code)).toEqual([
      "monthly",
      "quarterly",
      "half_yearly",
      "annual",
    ]);
    expect(catalog.addons.map((a) => a.code)).toEqual([
      "interactive",
      "premium",
      "recordings",
      "coaching",
    ]);
    expect(plan("annual").durationMonths).toBe(12);
  });

  it("describes a student's membership from the database", async () => {
    const ananya = await t.as("ananya.rao");
    const m = await t.core.billing.membership(ananya);
    expect(m.state).toBe("active");
    expect(m.current?.code).toBe("quarterly");
    expect(m.entitlements).toEqual(["live.base"]);
    expect(m.nextPlanStartsAt).toBe(m.current?.endsAt);
    expect(m.eligibleAddons.map((e) => e.addon.code)).toEqual([
      "interactive",
      "premium",
      "recordings",
      "coaching",
    ]);
    const kavya = await t.core.billing.membership(await t.as("kavya.nair"));
    // Premium covers Interactive; Half-yearly includes recordings.
    expect(kavya.eligibleAddons.map((e) => e.addon.code)).toEqual(["coaching"]);
    expect((await t.core.billing.membership(await t.as("vikram.shah"))).state).toBe("expired");
    expect((await t.core.billing.membership(await t.as("imran.khan"))).state).toBe("none");
  });
});

describe("quotes (prices come only from the server)", () => {
  it("prices a new plan from now and an early renewal from the current end", async () => {
    const fresh = await newStudent();
    const q = await t.core.billing.quote(fresh, { planId: plan("quarterly").id, addonIds: [] });
    expect(q.totalPaise).toBe(plan("quarterly").pricePaise);
    expect(q.renewal).toBe(false);
    expect(q.lines[0]!.endsAt).toBe(addMonths(clock, 3).toISOString());

    const ananya = await t.as("ananya.rao");
    const current = (await t.core.billing.membership(ananya)).current!;
    const renewal = await t.core.billing.quote(ananya, {
      planId: plan("monthly").id,
      addonIds: [],
    });
    expect(renewal.renewal).toBe(true);
    expect(renewal.lines[0]!.startsAt).toBe(current.endsAt);
  });

  it("prices add-ons with a plan for the whole term, and alone pro-rated to the plan's end", async () => {
    const fresh = await newStudent();
    const q = await t.core.billing.quote(fresh, {
      planId: plan("quarterly").id,
      addonIds: [addon("interactive").id],
    });
    expect(q.totalPaise).toBe(
      plan("quarterly").pricePaise + addon("interactive").monthlyPricePaise * 3,
    );

    const ananya = await t.as("ananya.rao");
    const current = (await t.core.billing.membership(ananya)).current!;
    const days = Math.ceil((new Date(current.endsAt).getTime() - clock.getTime()) / DAY);
    const alone = await t.core.billing.quote(ananya, { addonIds: [addon("interactive").id] });
    expect(alone.totalPaise).toBe(
      proratedAddonPrice(addon("interactive").monthlyPricePaise, days, DEFAULT_BILLING_RULES),
    );
    expect(alone.lines[0]!.endsAt).toBe(current.endsAt);
  });

  it("refuses add-ons without an active plan, duplicates and overlaps", async () => {
    const interactive = addon("interactive").id;
    expect(
      await code(t.core.billing.quote(await t.as("vikram.shah"), { addonIds: [interactive] })),
    ).toBe("SUBSCRIPTION_REQUIRED");
    expect(
      await code(t.core.billing.quote(await t.as("imran.khan"), { addonIds: [interactive] })),
    ).toBe("SUBSCRIPTION_REQUIRED");
    expect(
      await code(t.core.billing.quote(await t.as("rahul.verma"), { addonIds: [interactive] })),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(t.core.billing.quote(await t.as("kavya.nair"), { addonIds: [interactive] })),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(
        t.core.billing.quote(await t.as("ananya.rao"), {
          addonIds: [interactive, addon("premium").id],
        }),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(
        t.core.billing.quote(await newStudent(), {
          planId: plan("half_yearly").id,
          addonIds: [addon("recordings").id],
        }),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });

  it("lets only students buy", async () => {
    const input = { planId: plan("monthly").id, addonIds: [] };
    expect(await code(order(await t.as("admin"), input))).toBe("FORBIDDEN");
    expect(await code(order(await t.as("meera.iyer"), input))).toBe("FORBIDDEN");
  });
});

describe("orders and verification", () => {
  it("creates a Razorpay order for the server's amount and grants nothing yet", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    expect(o.razorpay.amountPaise).toBe(plan("monthly").pricePaise);
    expect(rz.orders.get(o.razorpay.orderId)?.amount).toBe(plan("monthly").pricePaise);
    expect(o.razorpay.keyId).toBe(rz.config.keyId);
    expect(o.receiptNumber).toMatch(/^RCPT-\d{4}-\d{5,}$/);
    expect((await paymentRow(o.paymentId)).status).toBe("pending");
    expect(await ents(buyer)).toEqual([]);
  });

  it("replays an order for the same idempotency key and refuses the key for anything else", async () => {
    const buyer = await newStudent();
    const input = { planId: plan("monthly").id, addonIds: [] };
    const first = await order(buyer, input, "checkout-key-0001");
    const again = await order(buyer, input, "checkout-key-0001");
    expect(again.paymentId).toBe(first.paymentId);
    expect(again.razorpay.orderId).toBe(first.razorpay.orderId);
    expect(
      await code(order(buyer, { planId: plan("annual").id, addonIds: [] }, "checkout-key-0001")),
    ).toBe("CONFLICT");
    expect(await code(order(buyer, input, "bad key!"))).toBe("VALIDATION_FAILED");
  });

  it("activates only after the signature checks out and Razorpay reports the capture", async () => {
    const buyer = await newStudent();
    const { result, order: o } = await buy(buyer, { planId: plan("quarterly").id, addonIds: [] });
    expect(result.payment.status).toBe("captured");
    expect(result.membership.state).toBe("active");
    expect(result.membership.current?.code).toBe("quarterly");
    expect(await ents(buyer)).toEqual(["live.base"]);
    expect(result.payment.receipt?.receiptNumber).toBe(o.receiptNumber);
    expect(result.payment.receipt?.periods[0]?.endsAt).toBe(addMonths(clock, 3).toISOString());
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "payment.captured"), eq(auditLogs.entityId, o.paymentId)));
    expect(audit).toBeDefined();
  });

  it("rejects a forged checkout signature and grants nothing", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const { checkout } = rz.pay(o.razorpay.orderId);
    expect(
      await code(
        t.core.billing.verify(
          buyer,
          { paymentId: o.paymentId, ...checkout, razorpaySignature: "0".repeat(64) },
          meta(),
        ),
      ),
    ).toBe("VALIDATION_FAILED");
    // A real signature for a different order can't be replayed against this one.
    const other = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const elsewhere = rz.pay(other.razorpay.orderId).checkout;
    expect(
      await code(
        t.core.billing.verify(
          buyer,
          { ...elsewhere, paymentId: o.paymentId, razorpayOrderId: o.razorpay.orderId },
          meta(),
        ),
      ),
    ).toBe("VALIDATION_FAILED");
    expect((await paymentRow(o.paymentId)).status).toBe("pending");
    expect(await ents(buyer)).toEqual([]);
  });

  it("does not treat a successful checkout as payment: an uncaptured or failed payment grants nothing", async () => {
    const buyer = await newStudent();
    const created = await buy(
      buyer,
      { planId: plan("monthly").id, addonIds: [] },
      { status: "created" },
    );
    expect(created.result.payment.status).toBe("pending");
    const failed = await buy(
      buyer,
      { planId: plan("monthly").id, addonIds: [] },
      {
        status: "failed",
        error: { code: "BAD_REQUEST_ERROR", description: "Payment was declined by the bank." },
      },
    );
    expect(failed.result.payment.status).toBe("failed");
    expect(failed.result.payment.failureReason).toBe("Payment was declined by the bank.");
    expect(await ents(buyer)).toEqual([]);
  });

  it("captures an authorized payment for exactly the order amount", async () => {
    const buyer = await newStudent();
    const { result } = await buy(
      buyer,
      { planId: plan("monthly").id, addonIds: [] },
      { status: "authorized" },
    );
    expect(result.payment.status).toBe("captured");
    expect(rz.calls.some((c) => c.op === "capturePayment")).toBe(true);
  });

  it("never activates when Razorpay's amount differs from the order", async () => {
    const buyer = await newStudent();
    const { result, order: o } = await buy(
      buyer,
      { planId: plan("annual").id, addonIds: [] },
      { amount: 100 },
    );
    expect(result.payment.status).toBe("pending");
    expect((await paymentRow(o.paymentId)).reviewReason).toMatch(/expected/);
    expect(await ents(buyer)).toEqual([]);
  });

  it("keeps a payment's amount and line items fixed in the database", async () => {
    const buyer = await newStudent();
    const { order: o } = await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    await expect(
      t.core.db.update(payments).set({ amountPaise: 100 }).where(eq(payments.id, o.paymentId)),
    ).rejects.toThrow();
    await expect(
      t.core.db.update(payments).set({ status: "pending" }).where(eq(payments.id, o.paymentId)),
    ).rejects.toThrow();
    await expect(t.core.db.delete(payments).where(eq(payments.id, o.paymentId))).rejects.toThrow();
  });

  it("stacks an early renewal after the current plan", async () => {
    const buyer = await newStudent();
    const first = await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    const firstEnd = first.result.membership.current!.endsAt;
    const second = await buy(buyer, { planId: plan("quarterly").id, addonIds: [] });
    expect(second.result.membership.current?.endsAt).toBe(firstEnd);
    expect(second.result.membership.upcoming).toHaveLength(1);
    expect(second.result.membership.upcoming[0]!.startsAt).toBe(firstEnd);
    expect(second.result.membership.upcoming[0]!.endsAt).toBe(
      addMonths(new Date(firstEnd), 3).toISOString(),
    );
  });

  it("adds a pro-rated add-on that ends with the plan", async () => {
    const buyer = await newStudent();
    const base = await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    const { result } = await buy(buyer, { addonIds: [addon("premium").id] });
    expect(result.membership.addons.map((a) => a.code)).toEqual(["premium"]);
    expect(result.membership.addons[0]!.endsAt).toBe(base.result.membership.current!.endsAt);
    expect(await ents(buyer)).toEqual(["classroom.interactive", "classroom.premium", "live.base"]);
  });

  it("lets a student close checkout and still honours a capture that arrives later", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const closed = await t.core.billing.cancel(buyer, o.paymentId, meta());
    expect(closed.status).toBe("cancelled");
    const { payment } = rz.pay(o.razorpay.orderId);
    expect((await deliver("payment.captured", payment)).status).toBe("processed");
    expect((await paymentRow(o.paymentId)).status).toBe("captured");
    expect(await ents(buyer)).toEqual(["live.base"]);
  });

  it("activates nothing when Razorpay reports a different captured amount", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const row = await paymentRow(o.paymentId);
    // A correctly signed webhook, but for less than the order is worth.
    const { payment } = rz.pay(o.razorpay.orderId, { amount: row.amountPaise - 100 });
    expect((await deliver("payment.captured", payment)).status).toBe("processed");

    const after = await paymentRow(o.paymentId);
    expect(after.status).toBe("pending");
    expect(after.reviewReason).toMatch(/Nothing was activated/);
    expect(await ents(buyer)).toEqual([]);
    const audit = await t.core.db
      .select()
      .from(auditLogs)
      .where(
        and(eq(auditLogs.action, "payment.amount_mismatch"), eq(auditLogs.entityId, o.paymentId)),
      );
    expect(audit).toHaveLength(1);
  });

  it("keeps one student's payments private from another", async () => {
    const a = await newStudent();
    const b = await newStudent();
    const o = await order(a, { planId: plan("monthly").id, addonIds: [] });
    expect(await code(t.core.billing.myPayment(b, o.paymentId))).toBe("NOT_FOUND");
    // Another student can't cancel it either, and it stays open for its owner.
    expect(await code(t.core.billing.cancel(b, o.paymentId, meta()))).toBe("NOT_FOUND");
    expect((await t.core.billing.myPayment(a, o.paymentId)).status).toBe("pending");
    const { checkout } = rz.pay(o.razorpay.orderId);
    expect(
      await code(t.core.billing.verify(b, { paymentId: o.paymentId, ...checkout }, meta())),
    ).toBe("NOT_FOUND");
    expect((await t.core.billing.myPayments(a, { limit: 25 })).data.map((p) => p.id)).toContain(
      o.paymentId,
    );
    expect((await t.core.billing.myPayments(b, { limit: 25 })).data).toHaveLength(0);
  });
});

describe("webhooks", () => {
  it("activates from payment.captured alone, once, however often it is delivered", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const { payment } = rz.pay(o.razorpay.orderId);
    const w = rz.webhook("payment.captured", payment);
    const deliverAgain = () =>
      t.core.billing.handleWebhook({ body: w.body, signature: w.signature, eventId: w.eventId });
    expect((await deliverAgain()).status).toBe("processed");
    expect((await deliverAgain()).status).toBe("duplicate");
    // order.paid for the same payment is a different event: recorded, but changes nothing.
    expect((await deliver("order.paid", payment)).status).toBe("processed");
    const items = await t.core.db
      .select()
      .from(studentSubscriptions)
      .where(eq(studentSubscriptions.studentId, buyer.userId));
    expect(items.filter((i) => i.status === "active")).toHaveLength(1);
    const events = await t.core.db
      .select()
      .from(paymentEvents)
      .where(eq(paymentEvents.paymentId, o.paymentId));
    expect(events).toHaveLength(2);
    // The verify call after the webhook is a no-op that reports the same state.
    const late = await t.core.billing.verify(
      buyer,
      {
        paymentId: o.paymentId,
        razorpayOrderId: o.razorpay.orderId,
        razorpayPaymentId: payment.id,
        razorpaySignature: signRazorpay.payment(
          rz.config.keySecret,
          o.razorpay.orderId,
          payment.id,
        ),
      },
      meta(),
    );
    expect(late.payment.status).toBe("captured");
    expect(late.membership.state).toBe("active");
  });

  it("rejects forged, tampered and unsigned deliveries", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const { payment } = rz.pay(o.razorpay.orderId);
    const forged = rz.webhook("payment.captured", payment, { secret: "not-the-webhook-secret" });
    expect(
      await code(
        t.core.billing.handleWebhook({
          body: forged.body,
          signature: forged.signature,
          eventId: forged.eventId,
        }),
      ),
    ).toBe("BAD_SIGNATURE");
    const real = rz.webhook("payment.captured", payment);
    const tampered = real.body.replace(`"amount":${payment.amount}`, '"amount":100');
    expect(
      await code(
        t.core.billing.handleWebhook({
          body: tampered,
          signature: real.signature,
          eventId: real.eventId,
        }),
      ),
    ).toBe("BAD_SIGNATURE");
    expect(
      await code(
        t.core.billing.handleWebhook({ body: real.body, signature: null, eventId: real.eventId }),
      ),
    ).toBe("BAD_SIGNATURE");
    expect((await paymentRow(o.paymentId)).status).toBe("pending");
    expect(
      await t.core.db.select().from(paymentEvents).where(eq(paymentEvents.paymentId, o.paymentId)),
    ).toHaveLength(0);
  });

  it("records a failed attempt, then activates a successful retry; a late failure never undoes it", async () => {
    const buyer = await newStudent();
    const o = await order(buyer, { planId: plan("monthly").id, addonIds: [] });
    const declined = rz.pay(o.razorpay.orderId, {
      status: "failed",
      error: { code: "BAD_REQUEST_ERROR", description: "Card declined" },
    }).payment;
    await deliver("payment.failed", declined);
    expect((await paymentRow(o.paymentId)).status).toBe("failed");
    const retry = rz.pay(o.razorpay.orderId).payment;
    await deliver("payment.captured", retry);
    await deliver("payment.failed", declined); // redelivered out of order
    const row = await paymentRow(o.paymentId);
    expect(row.status).toBe("captured");
    expect(row.providerPaymentId).toBe(retry.id);
    expect(await ents(buyer)).toEqual(["live.base"]);
  });

  it("revokes access on a full refund and only flags a partial one", async () => {
    const full = await newStudent();
    const a = await buy(full, { planId: plan("monthly").id, addonIds: [addon("interactive").id] });
    await deliver("refund.processed", rz.refund(a.attempt.payment.id));
    expect((await paymentRow(a.order.paymentId)).status).toBe("refunded");
    expect(await ents(full)).toEqual([]);

    const partial = await newStudent();
    const b = await buy(partial, { planId: plan("monthly").id, addonIds: [] });
    await deliver("refund.created", rz.refund(b.attempt.payment.id, 10_000));
    const row = await paymentRow(b.order.paymentId);
    expect(row.status).toBe("captured");
    expect(row.refundedPaise).toBe(10_000);
    expect(row.reviewReason).toMatch(/Partial refund/);
    expect(await ents(partial)).toEqual(["live.base"]);
  });

  it("records events for unknown orders without acting on them", async () => {
    const stray = {
      id: "pay_stray0001",
      amount: 100,
      currency: "INR",
      status: "captured" as const,
      order_id: "order_notours001",
      amount_refunded: 0,
    };
    expect((await deliver("payment.captured", stray)).status).toBe("ignored");
  });
});

describe("maintenance job", () => {
  it("settles a captured order nobody verified, and closes abandoned checkouts", async () => {
    const quiet = await newStudent();
    const settled = await order(quiet, { planId: plan("monthly").id, addonIds: [] });
    rz.pay(settled.razorpay.orderId, { status: "authorized" });
    const abandoned = await order(await newStudent(), { planId: plan("monthly").id, addonIds: [] });

    clock = new Date(clock.getTime() + 10 * 60_000);
    const first = await t.core.billing.runMaintenance();
    expect(first.reconciled).toBeGreaterThanOrEqual(1);
    expect((await paymentRow(settled.paymentId)).status).toBe("captured");
    expect(await ents(quiet)).toEqual(["live.base"]);

    clock = new Date(clock.getTime() + 25 * 3_600_000);
    const later = await t.core.billing.runMaintenance();
    expect(later.abandoned).toBeGreaterThanOrEqual(1);
    expect((await paymentRow(abandoned.paymentId)).status).toBe("cancelled");
  });

  it("expires plans once their end has passed", async () => {
    const buyer = await newStudent();
    await buy(buyer, { planId: plan("monthly").id, addonIds: [addon("coaching").id] });
    const saved = clock;
    clock = new Date(addMonths(clock, 1).getTime() + 60_000);
    const result = await t.core.billing.runMaintenance();
    expect(result.expired).toBeGreaterThanOrEqual(2);
    expect(await ents(buyer)).toEqual([]);
    expect((await t.core.billing.membership(buyer)).state).toBe("expired");
    clock = saved;
  });

  it("refunds-due an add-on paid after its plan ended", async () => {
    const buyer = await newStudent();
    await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    const o = await order(buyer, { addonIds: [addon("recordings").id] });
    const saved = clock;
    clock = new Date(addMonths(clock, 1).getTime() + 60_000);
    const { payment } = rz.pay(o.razorpay.orderId);
    await deliver("payment.captured", payment);
    const row = await paymentRow(o.paymentId);
    expect(row.status).toBe("captured");
    expect(row.reviewReason).toMatch(/Refund due/);
    expect(await ents(buyer)).toEqual([]);
    clock = saved;
  });
});

describe("admin", () => {
  it("creates and reprices plans with an audit trail; existing items keep their price", async () => {
    const admin = await t.as("admin");
    const created = await t.core.billingAdmin.createPlan(
      admin,
      {
        code: "test_plan",
        name: "Test Plan",
        description: "",
        durationMonths: 2,
        pricePaise: 200_000,
        entitlements: ["live.base"],
        features: [],
        highlighted: false,
        sortOrder: 9,
        active: true,
      },
      meta(),
    );
    const buyer = await newStudent();
    await buy(buyer, { planId: created.id, addonIds: [] });
    const repriced = await t.core.billingAdmin.updatePlan(
      admin,
      created.id,
      { pricePaise: 250_000, reason: "New season pricing" },
      meta(),
    );
    expect(repriced.pricePaise).toBe(250_000);
    expect(repriced.activeCount).toBe(1);
    const [item] = await t.core.db
      .select()
      .from(studentSubscriptions)
      .where(eq(studentSubscriptions.studentId, buyer.userId));
    expect(item!.unitPricePaise).toBe(200_000);
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(and(eq(auditLogs.action, "plan.price_changed"), eq(auditLogs.entityId, created.id)));
    expect(audit?.before).toEqual({ pricePaise: 200_000 });

    await t.core.billingAdmin.updatePlan(admin, created.id, { active: false }, meta());
    expect((await t.core.billing.catalog()).plans.some((p) => p.id === created.id)).toBe(false);
    expect(
      await code(t.core.billing.quote(await newStudent(), { planId: created.id, addonIds: [] })),
    ).toBe("BUSINESS_RULE_VIOLATION");
    expect(
      await code(
        t.core.billingAdmin.createPlan(
          admin,
          {
            code: "test_plan",
            name: "Duplicate",
            description: "",
            durationMonths: 1,
            pricePaise: 100_000,
            entitlements: ["live.base"],
            features: [],
            highlighted: false,
            sortOrder: 0,
            active: true,
          },
          meta(),
        ),
      ),
    ).toBe("CONFLICT");
  });

  it("extends a plan, its add-ons and stacked renewals, with the reason in the audit log", async () => {
    const admin = await t.as("admin");
    const buyer = await newStudent();
    const first = await buy(buyer, {
      planId: plan("monthly").id,
      addonIds: [addon("interactive").id],
    });
    await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    const current = first.result.membership.current!;
    const changed = await t.core.billingAdmin.extend(
      admin,
      current.id,
      { days: 7, reason: "Missed classes during the outage" },
      meta(),
    );
    expect(changed).toHaveLength(3);
    const m = await t.core.billing.membership(buyer);
    const shift = 7 * DAY;
    expect(new Date(m.current!.endsAt).getTime()).toBe(new Date(current.endsAt).getTime() + shift);
    expect(m.addons[0]!.endsAt).toBe(m.current!.endsAt);
    expect(m.upcoming[0]!.startsAt).toBe(m.current!.endsAt);
    const [audit] = await t.core.db
      .select()
      .from(auditLogs)
      .where(
        and(eq(auditLogs.action, "subscription.extended"), eq(auditLogs.entityId, current.id)),
      );
    expect((audit?.after as { reason: string }).reason).toBe("Missed classes during the outage");
    expect(
      await code(
        t.core.billingAdmin.extend(admin, m.addons[0]!.id, { days: 1, reason: "nope" }, meta()),
      ),
    ).toBe("BUSINESS_RULE_VIOLATION");
  });

  it("grants a complimentary plan that stacks and is audit logged", async () => {
    const admin = await t.as("admin");
    const vikram = await t.as("vikram.shah");
    const items = await t.core.billingAdmin.grant(
      admin,
      {
        studentId: vikram.userId,
        planId: plan("monthly").id,
        addonIds: [addon("interactive").id],
        reason: "Scholarship",
      },
      meta(),
    );
    expect(items.map((i) => i.source)).toEqual(["complimentary", "complimentary"]);
    expect(await ents(vikram)).toEqual(["classroom.interactive", "live.base"]);
    expect(
      await code(
        t.core.billingAdmin.grant(
          admin,
          {
            studentId: admin.userId,
            planId: plan("monthly").id,
            addonIds: [],
            reason: "Not a student",
          },
          meta(),
        ),
      ),
    ).toBe("NOT_FOUND");
  });

  it("lists payments with filters and reports subscriptions", async () => {
    const list = await t.core.billingAdmin.listPayments({ status: "captured", limit: 5 });
    expect(list.data.length).toBe(5);
    expect(list.nextCursor).not.toBeNull();
    const next = await t.core.billingAdmin.listPayments({
      status: "captured",
      limit: 5,
      cursor: list.nextCursor!,
    });
    expect(next.data.map((p) => p.id)).not.toContain(list.data[0]!.id);
    const byName = await t.core.billingAdmin.listPayments({ q: "Ananya", limit: 25 });
    expect(byName.data.every((p) => p.student.name === "Ananya Rao")).toBe(true);
    const detail = await t.core.billingAdmin.getPayment(list.data[0]!.id);
    expect(detail.items.length).toBeGreaterThan(0);

    const subs = await t.core.billingAdmin.listSubscriptions({ kind: "addon", limit: 50 });
    expect(subs.data.every((s) => s.kind === "addon")).toBe(true);

    const report = await t.core.billingAdmin.report();
    expect(report.members.active).toBeGreaterThan(4);
    expect(report.revenueByMonth).toHaveLength(12);
    expect(report.last30Days.capturedPaise).toBeGreaterThan(0);
    expect(report.plans.find((p) => p.name === "Quarterly")!.active).toBeGreaterThanOrEqual(2);
    expect(report.needsReview).toBeGreaterThan(0);
  });
});

describe("without Razorpay configured", () => {
  it("answers SERVICE_UNAVAILABLE for checkout and webhooks but still shows plans", async () => {
    const bare = await createSeededTestCore();
    const imran = await bare.as("imran.khan");
    expect((await bare.core.billing.catalog()).plans.length).toBe(4);
    expect(
      await code(
        bare.core.billing.createOrder(
          imran,
          { planId: catalog.plans[0]!.id, addonIds: [] },
          null,
          meta(),
        ),
      ),
    ).toBe("SERVICE_UNAVAILABLE");
    expect(
      await code(bare.core.billing.handleWebhook({ body: "{}", signature: "x", eventId: null })),
    ).toBe("SERVICE_UNAVAILABLE");
    const [row] = await bare.core.db
      .select()
      .from(users)
      .where(eq(users.email, seedEmail("imran.khan")));
    expect(row).toBeDefined();
  });
});

describe("notifications", () => {
  async function inbox(actor: Actor) {
    return t.core.db.select().from(notifications).where(eq(notifications.userId, actor.userId));
  }

  it("tells the student when a payment is received and when it is refunded", async () => {
    const buyer = await newStudent();
    const a = await buy(buyer, { planId: plan("monthly").id, addonIds: [] });
    await deliver("payment.captured", a.attempt.payment); // a redelivery adds nothing
    await deliver("refund.processed", rz.refund(a.attempt.payment.id));
    const rows = await inbox(buyer);
    expect(rows.map((r) => r.title)).toEqual(["Payment received", "Refund recorded"]);
    expect(rows[0]!.data).toEqual({ paymentId: a.order.paymentId });
    expect(rows[0]!.body).toContain(a.order.receiptNumber);
  });

  it("reminds 7, 3 and 1 days before a plan ends, once each, unless a renewal is booked", async () => {
    const lapsing = await newStudent();
    const renewing = await newStudent();
    await buy(lapsing, { planId: plan("monthly").id, addonIds: [] });
    await buy(renewing, { planId: plan("monthly").id, addonIds: [] });
    await buy(renewing, { planId: plan("monthly").id, addonIds: [] }); // stacks after the first
    const [item] = await t.core.db
      .select()
      .from(studentSubscriptions)
      .where(eq(studentSubscriptions.studentId, lapsing.userId));
    const reminders = async () =>
      (await inbox(lapsing)).filter((r) => r.dedupeKey?.startsWith("renewal-reminder:"));

    clock = new Date(item!.endsAt.getTime() - 5 * DAY);
    expect((await t.core.billing.runMaintenance()).reminders).toBeGreaterThan(0);
    await t.core.billing.runMaintenance();
    expect((await reminders()).map((r) => r.title)).toEqual(["Your membership ends in 5 days"]);

    clock = new Date(item!.endsAt.getTime() - 2 * DAY);
    await t.core.billing.runMaintenance();
    clock = new Date(item!.endsAt.getTime() - 12 * 3_600_000);
    await t.core.billing.runMaintenance();
    expect((await reminders()).map((r) => r.title)).toEqual([
      "Your membership ends in 5 days",
      "Your membership ends in 2 days",
      "Your membership ends within 24 hours",
    ]);
    expect(
      (await inbox(renewing)).filter((r) => r.dedupeKey?.startsWith("renewal-reminder:")),
    ).toHaveLength(0);
  });
});
