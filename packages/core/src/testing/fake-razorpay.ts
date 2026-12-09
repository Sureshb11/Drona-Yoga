import { randomBytes } from "node:crypto";
import {
  signRazorpay,
  type RazorpayConfig,
  type RazorpayGateway,
  type RazorpayOrder,
  type RazorpayPayment,
} from "../billing/razorpay";

/** Test-only Razorpay credentials (the fake never talks to Razorpay). */
export const TEST_RAZORPAY_CONFIG: RazorpayConfig = {
  keyId: "rzp_test_FakeKey000001",
  keySecret: "fake-key-secret-for-tests-only",
  webhookSecret: "fake-webhook-secret-for-tests-only",
};

const rid = (prefix: string) => `${prefix}_${randomBytes(7).toString("hex")}`;

/**
 * An in-memory Razorpay: orders, payment attempts, capture and refunds. Signatures use the same
 * HMAC-SHA256 scheme as Razorpay, so the service's real verification code runs in tests.
 */
export function createFakeRazorpay(config: RazorpayConfig = TEST_RAZORPAY_CONFIG) {
  const orders = new Map<string, RazorpayOrder & { notes: Record<string, string> }>();
  const paymentsById = new Map<string, RazorpayPayment>();
  const calls: { op: string; arg: string }[] = [];
  let failNextOrder = false;

  const gateway: RazorpayGateway = {
    async createOrder({ amountPaise, currency, receipt, notes }) {
      calls.push({ op: "createOrder", arg: receipt });
      if (failNextOrder) {
        failNextOrder = false;
        throw new Error("Razorpay unavailable (fake)");
      }
      const order = {
        id: rid("order"),
        amount: amountPaise,
        currency,
        receipt,
        status: "created",
        notes,
      };
      orders.set(order.id, order);
      return { id: order.id, amount: order.amount, currency, receipt, status: order.status };
    },
    async fetchPayment(paymentId) {
      calls.push({ op: "fetchPayment", arg: paymentId });
      const p = paymentsById.get(paymentId);
      if (!p) throw new Error(`No such payment ${paymentId} (fake)`);
      return { ...p };
    },
    async fetchOrderPayments(orderId) {
      calls.push({ op: "fetchOrderPayments", arg: orderId });
      return [...paymentsById.values()]
        .filter((p) => p.order_id === orderId)
        .map((p) => ({ ...p }));
    },
    async capturePayment(paymentId, amountPaise, currency) {
      calls.push({ op: "capturePayment", arg: paymentId });
      const p = paymentsById.get(paymentId);
      if (!p) throw new Error(`No such payment ${paymentId} (fake)`);
      if (p.status !== "authorized") throw new Error("Payment is not authorized (fake)");
      if (p.amount !== amountPaise || p.currency !== currency)
        throw new Error("Amount mismatch (fake)");
      p.status = "captured";
      p.captured = true;
      return { ...p };
    },
  };

  /** A payment attempt on an order, as Checkout would create it. */
  function pay(
    orderId: string,
    options: {
      status?: RazorpayPayment["status"];
      amount?: number;
      method?: string;
      error?: { code: string; description: string };
    } = {},
  ) {
    const order = orders.get(orderId);
    if (!order) throw new Error(`No such order ${orderId} (fake)`);
    const payment: RazorpayPayment = {
      id: rid("pay"),
      entity: "payment",
      amount: options.amount ?? order.amount,
      currency: order.currency,
      status: options.status ?? "captured",
      order_id: orderId,
      method: options.method ?? "upi",
      amount_refunded: 0,
      refund_status: null,
      captured: (options.status ?? "captured") === "captured",
      error_code: options.error?.code ?? null,
      error_description: options.error?.description ?? null,
      error_reason: null,
      created_at: Math.floor(Date.now() / 1000),
    };
    paymentsById.set(payment.id, payment);
    return {
      payment,
      /** What Checkout hands the browser on success. */
      checkout: {
        razorpayOrderId: orderId,
        razorpayPaymentId: payment.id,
        razorpaySignature: signRazorpay.payment(config.keySecret, orderId, payment.id),
      },
    };
  }

  function refund(paymentId: string, amount?: number) {
    const p = paymentsById.get(paymentId);
    if (!p) throw new Error(`No such payment ${paymentId} (fake)`);
    p.amount_refunded = Math.min(p.amount, p.amount_refunded + (amount ?? p.amount));
    p.refund_status = p.amount_refunded >= p.amount ? "full" : "partial";
    if (p.amount_refunded >= p.amount) p.status = "refunded";
    return { ...p };
  }

  /** A signed webhook delivery for an event about this payment, as Razorpay sends it. */
  function webhook(
    event: string,
    payment: RazorpayPayment,
    options: { eventId?: string; secret?: string; refundAmount?: number } = {},
  ) {
    const payload: Record<string, unknown> = { payment: { entity: payment } };
    if (event.startsWith("refund.")) {
      payload.refund = {
        entity: {
          id: rid("rfnd"),
          amount: options.refundAmount ?? payment.amount_refunded,
          payment_id: payment.id,
          status: event === "refund.processed" ? "processed" : "pending",
        },
      };
    }
    if (event === "order.paid" && payment.order_id) {
      const order = orders.get(payment.order_id);
      payload.order = { entity: { id: payment.order_id, amount: order?.amount, status: "paid" } };
    }
    const body = JSON.stringify({
      entity: "event",
      account_id: "acc_fake",
      event,
      contains: Object.keys(payload),
      payload,
      created_at: Math.floor(Date.now() / 1000),
    });
    return {
      body,
      signature: signRazorpay.webhook(options.secret ?? config.webhookSecret, body),
      eventId: options.eventId ?? rid("evt"),
    };
  }

  return {
    config,
    gateway,
    orders,
    payments: paymentsById,
    calls,
    pay,
    refund,
    webhook,
    failNextOrder: () => {
      failNextOrder = true;
    },
  };
}

export type FakeRazorpay = ReturnType<typeof createFakeRazorpay>;
