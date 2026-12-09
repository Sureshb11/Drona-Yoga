import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

/**
 * Razorpay over its REST API (https://razorpay.com/docs/api/): no SDK, so nothing extra ships and
 * every response is validated here. Signature checks are local HMAC-SHA256 computations.
 * The key secret and webhook secret never leave the server; the key id is public by design.
 */
export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  /** The secret set on the webhook in the Razorpay dashboard (not the key secret). */
  webhookSecret: string;
}

export const razorpayPaymentSchema = z.object({
  id: z.string(),
  entity: z.literal("payment").optional(),
  amount: z.number().int(),
  currency: z.string(),
  status: z.enum(["created", "authorized", "captured", "refunded", "failed"]),
  order_id: z.string().nullable().optional(),
  method: z.string().nullable().optional(),
  amount_refunded: z.number().int().optional().default(0),
  refund_status: z.string().nullable().optional(),
  captured: z.boolean().optional(),
  error_code: z.string().nullable().optional(),
  error_description: z.string().nullable().optional(),
  error_reason: z.string().nullable().optional(),
  created_at: z.number().int().optional(),
});
export type RazorpayPayment = z.infer<typeof razorpayPaymentSchema>;

export const razorpayOrderSchema = z.object({
  id: z.string(),
  amount: z.number().int(),
  currency: z.string(),
  receipt: z.string().nullable().optional(),
  status: z.string(),
});
export type RazorpayOrder = z.infer<typeof razorpayOrderSchema>;

/** The parts of a webhook we act on. Other fields are ignored (and never stored). */
export const razorpayWebhookSchema = z.object({
  entity: z.literal("event").optional(),
  account_id: z.string().optional(),
  event: z.string().min(1).max(100),
  created_at: z.number().int().optional(),
  payload: z.object({
    payment: z.object({ entity: razorpayPaymentSchema }).optional(),
    order: z
      .object({ entity: razorpayOrderSchema.partial().extend({ id: z.string() }) })
      .optional(),
    refund: z
      .object({
        entity: z.object({
          id: z.string(),
          amount: z.number().int(),
          payment_id: z.string(),
          status: z.string().optional(),
        }),
      })
      .optional(),
  }),
});
export type RazorpayWebhook = z.infer<typeof razorpayWebhookSchema>;

/** What the service needs from Razorpay. The real one calls the API; tests use a fake. */
export interface RazorpayGateway {
  createOrder(input: {
    amountPaise: number;
    currency: string;
    receipt: string;
    notes: Record<string, string>;
  }): Promise<RazorpayOrder>;
  fetchPayment(paymentId: string): Promise<RazorpayPayment>;
  fetchOrderPayments(orderId: string): Promise<RazorpayPayment[]>;
  /** Captures an authorized payment for exactly this amount. */
  capturePayment(
    paymentId: string,
    amountPaise: number,
    currency: string,
  ): Promise<RazorpayPayment>;
}

export class RazorpayApiError extends Error {
  override name = "RazorpayApiError";
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
  ) {
    super(message);
  }
}

const API = "https://api.razorpay.com/v1";

/** The production gateway: Basic auth with the key id and secret, 15-second timeout per call. */
export function createRazorpayGateway(
  config: Pick<RazorpayConfig, "keyId" | "keySecret">,
  fetchImpl: typeof fetch = globalThis.fetch.bind(globalThis),
): RazorpayGateway {
  const auth = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64")}`;

  async function call<T extends z.ZodType>(
    path: string,
    schema: T,
    init: { method?: "GET" | "POST"; body?: unknown } = {},
  ): Promise<z.output<T>> {
    const response = await fetchImpl(`${API}${path}`, {
      method: init.method ?? "GET",
      headers: {
        authorization: auth,
        accept: "application/json",
        ...(init.body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      signal: AbortSignal.timeout(15_000),
    });
    const json: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const error = (json as { error?: { code?: string; description?: string } } | null)?.error;
      throw new RazorpayApiError(
        `Razorpay ${init.method ?? "GET"} ${path.split("/")[1]} failed (${response.status}): ${error?.description ?? "no description"}`,
        response.status,
        error?.code ?? null,
      );
    }
    return schema.parse(json);
  }

  return {
    createOrder: ({ amountPaise, currency, receipt, notes }) =>
      call("/orders", razorpayOrderSchema, {
        method: "POST",
        body: { amount: amountPaise, currency, receipt, notes },
      }),
    fetchPayment: (paymentId) =>
      call(`/payments/${encodeURIComponent(paymentId)}`, razorpayPaymentSchema),
    fetchOrderPayments: async (orderId) =>
      (
        await call(
          `/orders/${encodeURIComponent(orderId)}/payments`,
          z.object({ items: z.array(razorpayPaymentSchema) }),
        )
      ).items,
    capturePayment: (paymentId, amountPaise, currency) =>
      call(`/payments/${encodeURIComponent(paymentId)}/capture`, razorpayPaymentSchema, {
        method: "POST",
        body: { amount: amountPaise, currency },
      }),
  };
}

function hmacHex(secret: string, message: string): string {
  return createHmac("sha256", secret).update(message, "utf8").digest("hex");
}

function safeEqualHex(expected: string, received: string): boolean {
  if (!/^[a-f0-9]{64}$/.test(received)) return false;
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(received, "hex"));
}

/**
 * Checkout's success signature: HMAC-SHA256(order_id + "|" + payment_id, key secret). It proves
 * Razorpay issued this payment id for our order. It does NOT prove the money was captured; the
 * service fetches the payment from Razorpay before granting anything.
 */
export function verifyPaymentSignature(
  keySecret: string,
  orderId: string,
  paymentId: string,
  signature: string,
): boolean {
  return safeEqualHex(hmacHex(keySecret, `${orderId}|${paymentId}`), signature);
}

/** Webhook signature: HMAC-SHA256 of the exact raw body with the webhook secret (X-Razorpay-Signature). */
export function verifyWebhookSignature(
  webhookSecret: string,
  rawBody: string,
  signature: string | null,
): boolean {
  if (!signature) return false;
  return safeEqualHex(hmacHex(webhookSecret, rawBody), signature);
}

/** Test helpers and fakes sign exactly the way Razorpay does. */
export const signRazorpay = {
  payment: (keySecret: string, orderId: string, paymentId: string) =>
    hmacHex(keySecret, `${orderId}|${paymentId}`),
  webhook: (webhookSecret: string, rawBody: string) => hmacHex(webhookSecret, rawBody),
};

export const sha256Hex = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

/** Payment method names Razorpay reports, mapped to ours; anything else is stored as unknown. */
export function mapPaymentMethod(
  method: string | null | undefined,
): "upi" | "card" | "netbanking" | "wallet" | "emi" | "paylater" | null {
  switch (method) {
    case "upi":
    case "card":
    case "netbanking":
    case "wallet":
    case "emi":
    case "paylater":
      return method;
    case "cardless_emi":
      return "emi";
    default:
      return null;
  }
}

/**
 * The webhook payload as stored: identifiers, amounts, statuses and error codes only. Card
 * details, VPAs, bank accounts, email, phone and notes are dropped (SECURITY.md §7).
 */
export function redactWebhook(event: RazorpayWebhook): Record<string, unknown> {
  const p = event.payload.payment?.entity;
  const r = event.payload.refund?.entity;
  const o = event.payload.order?.entity;
  return {
    event: event.event,
    created_at: event.created_at ?? null,
    payment: p
      ? {
          id: p.id,
          order_id: p.order_id ?? null,
          amount: p.amount,
          currency: p.currency,
          status: p.status,
          method: p.method ?? null,
          amount_refunded: p.amount_refunded,
          refund_status: p.refund_status ?? null,
          error_code: p.error_code ?? null,
          error_reason: p.error_reason ?? null,
        }
      : null,
    order: o ? { id: o.id, amount: o.amount ?? null, status: o.status ?? null } : null,
    refund: r
      ? { id: r.id, amount: r.amount, payment_id: r.payment_id, status: r.status ?? null }
      : null,
  };
}
