import { describe, expect, it } from "vitest";
import {
  addMonths,
  addonPriceForTerm,
  daysBetween,
  DEFAULT_BILLING_RULES,
  formatReceiptNumber,
  formatRupees,
  graceUntil,
  nextPlanStart,
  proratedAddonPrice,
  roundUpToRupee,
} from "./pricing";
import {
  mapPaymentMethod,
  redactWebhook,
  signRazorpay,
  verifyPaymentSignature,
  verifyWebhookSignature,
} from "./razorpay";
import { createHmac } from "node:crypto";

const d = (s: string) => new Date(s);

describe("addMonths", () => {
  it("adds calendar months in UTC and keeps the time", () => {
    expect(addMonths(d("2026-03-15T06:30:00Z"), 1).toISOString()).toBe("2026-04-15T06:30:00.000Z");
    expect(addMonths(d("2026-11-10T00:00:00Z"), 3).toISOString()).toBe("2027-02-10T00:00:00.000Z");
    expect(addMonths(d("2026-01-01T00:00:00Z"), 12).toISOString()).toBe("2027-01-01T00:00:00.000Z");
  });
  it("clamps to the last day of a shorter month", () => {
    expect(addMonths(d("2027-01-31T10:00:00Z"), 1).toISOString()).toBe("2027-02-28T10:00:00.000Z");
    expect(addMonths(d("2028-01-31T10:00:00Z"), 1).toISOString()).toBe("2028-02-29T10:00:00.000Z");
    expect(addMonths(d("2026-08-31T10:00:00Z"), 6).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  });
});

describe("pro-rating (D-06)", () => {
  const rules = DEFAULT_BILLING_RULES;
  it("counts a started day as a day", () => {
    expect(daysBetween(d("2026-01-01T00:00:00Z"), d("2026-01-01T00:00:01Z"))).toBe(1);
    expect(daysBetween(d("2026-01-01T00:00:00Z"), d("2026-01-31T00:00:00Z"))).toBe(30);
    expect(daysBetween(d("2026-02-01T00:00:00Z"), d("2026-01-01T00:00:00Z"))).toBe(0);
  });
  it("charges the monthly price for the remaining days, rounded up to a rupee", () => {
    expect(proratedAddonPrice(49_900, 30, rules)).toBe(49_900);
    expect(proratedAddonPrice(49_900, 15, rules)).toBe(25_000); // 24,950 → ₹250
    expect(proratedAddonPrice(99_900, 61, rules)).toBe(203_200); // 2,03,130 → ₹2,032
  });
  it("never charges less than the minimum", () => {
    expect(proratedAddonPrice(49_900, 1, rules)).toBe(rules.addonMinimumPaise);
    expect(proratedAddonPrice(29_900, 3, { ...rules, addonMinimumPaise: 5_000 })).toBe(5_000);
  });
  it("prices an add-on bought with a plan for the whole term", () => {
    expect(addonPriceForTerm(49_900, 3)).toBe(149_700);
  });
  it("rounds paise up to whole rupees", () => {
    expect(roundUpToRupee(100)).toBe(100);
    expect(roundUpToRupee(101)).toBe(200);
  });
});

describe("renewals and grace", () => {
  const now = d("2026-12-08T10:00:00Z");
  it("starts a new plan now, or when the last paid plan ends", () => {
    expect(nextPlanStart(now, []).toISOString()).toBe(now.toISOString());
    expect(
      nextPlanStart(now, [d("2026-12-20T00:00:00Z"), d("2027-01-05T00:00:00Z")]).toISOString(),
    ).toBe("2027-01-05T00:00:00.000Z");
  });
  it("adds grace only when configured", () => {
    expect(graceUntil(now, 0)).toBeNull();
    expect(graceUntil(now, 3)?.toISOString()).toBe("2026-12-11T10:00:00.000Z");
  });
});

describe("receipts and display", () => {
  it("formats receipt numbers and rupees", () => {
    expect(formatReceiptNumber(2026, 42)).toBe("RCPT-2026-00042");
    expect(formatReceiptNumber(2027, 123456)).toBe("RCPT-2027-123456");
    expect(formatRupees(149_900)).toBe("₹1,499");
    expect(formatRupees(25_050)).toBe("₹250.50");
  });
});

describe("Razorpay signatures", () => {
  // Razorpay's documented scheme: HMAC-SHA256 hex of "order_id|payment_id" with the key secret.
  const secret = "key-secret";
  const expected = createHmac("sha256", secret).update("order_ABC123|pay_XYZ789").digest("hex");

  it("accepts the checkout signature computed the documented way", () => {
    expect(signRazorpay.payment(secret, "order_ABC123", "pay_XYZ789")).toBe(expected);
    expect(verifyPaymentSignature(secret, "order_ABC123", "pay_XYZ789", expected)).toBe(true);
  });
  it("rejects a signature for another order or payment, a wrong secret or junk", () => {
    expect(verifyPaymentSignature(secret, "order_OTHER1", "pay_XYZ789", expected)).toBe(false);
    expect(verifyPaymentSignature(secret, "order_ABC123", "pay_OTHER1", expected)).toBe(false);
    expect(verifyPaymentSignature("other", "order_ABC123", "pay_XYZ789", expected)).toBe(false);
    expect(verifyPaymentSignature(secret, "order_ABC123", "pay_XYZ789", "zz")).toBe(false);
    expect(
      verifyPaymentSignature(secret, "order_ABC123", "pay_XYZ789", expected.toUpperCase()),
    ).toBe(false);
  });
  it("verifies webhooks over the exact raw body", () => {
    const body = '{"event":"payment.captured","payload":{}}';
    const sig = createHmac("sha256", "wh").update(body).digest("hex");
    expect(verifyWebhookSignature("wh", body, sig)).toBe(true);
    expect(verifyWebhookSignature("wh", `${body} `, sig)).toBe(false);
    expect(verifyWebhookSignature("wh", body, null)).toBe(false);
    expect(verifyWebhookSignature("other", body, sig)).toBe(false);
  });
});

describe("payment data handling", () => {
  it("maps Razorpay methods and drops unknown ones", () => {
    expect(mapPaymentMethod("upi")).toBe("upi");
    expect(mapPaymentMethod("cardless_emi")).toBe("emi");
    expect(mapPaymentMethod("bank_transfer")).toBeNull();
    expect(mapPaymentMethod(undefined)).toBeNull();
  });
  it("stores no card, contact or VPA details from webhooks", () => {
    const stored = JSON.stringify(
      redactWebhook({
        event: "payment.captured",
        payload: {
          payment: {
            entity: {
              id: "pay_1",
              amount: 100,
              currency: "INR",
              status: "captured",
              order_id: "order_1",
              method: "card",
              amount_refunded: 0,
              // Fields Razorpay sends that must never be kept:
              ...({
                email: "a@b.c",
                contact: "+919999999999",
                vpa: "x@upi",
                card: { last4: "1111" },
              } as object),
            },
          },
        },
      }),
    );
    expect(stored).toContain("pay_1");
    for (const secret of ["a@b.c", "+919999999999", "x@upi", "1111"]) {
      expect(stored).not.toContain(secret);
    }
  });
});
