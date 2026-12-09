import type { CheckoutRequest } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { loadRazorpayCheckout, openRazorpayCheckout } from "@/lib/razorpay";
import { brand } from "@/lib/theme";

/** A fresh idempotency key per attempt: a retried request returns the same order. */
export function newIdempotencyKey(): string {
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  // Hermes without crypto.randomUUID: a v4-shaped id from Math.random is enough for this key,
  // which only de-duplicates retries of one attempt (it is not a secret).
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function describeCheckoutError(error: unknown): string | null {
  // react-native-razorpay rejects with { code, description } (or a JSON string of it).
  const value =
    typeof error === "string"
      ? (() => {
          try {
            return JSON.parse(error) as unknown;
          } catch {
            return { description: error };
          }
        })()
      : error;
  if (value && typeof value === "object" && "description" in value) {
    const d = (value as { description?: unknown }).description;
    if (typeof d === "string" && d.trim()) return d;
  }
  return null;
}

/**
 * Pays for a plan and/or add-ons with Razorpay's native Checkout. The server prices and creates
 * the order; the app only passes Checkout's result to the server to verify, then opens the
 * payment screen, which shows the server's answer (and polls until Razorpay confirms).
 */
export function useCheckout() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const pay = useCallback(async (input: CheckoutRequest) => {
    setBusy(true);
    setMessage(null);
    let paymentId: string | null = null;
    const checkout = loadRazorpayCheckout();
    if (!checkout) {
      setMessage("Payments aren't available in this version of the app. Please update it.");
      setBusy(false);
      return;
    }
    try {
      const order = await api.billing.createOrder(input, newIdempotencyKey());
      paymentId = order.paymentId;
      let result;
      try {
        result = await openRazorpayCheckout(checkout, {
          key: order.razorpay.keyId,
          order_id: order.razorpay.orderId,
          amount: order.razorpay.amountPaise,
          currency: order.razorpay.currency,
          name: brand.name,
          description: order.razorpay.description,
          prefill: order.razorpay.prefill,
          notes: { receipt: order.receiptNumber },
          theme: { color: brand.primaryColor },
          retry: { enabled: true },
        });
      } catch (checkoutError) {
        // Closed or failed before a payment was handed over: release the order. If money did
        // move, Razorpay's webhook still reaches the server, which records it.
        void api.billing.cancel(order.paymentId).catch(() => undefined);
        const reason = describeCheckoutError(checkoutError);
        setMessage(
          reason && !/cancel/i.test(reason)
            ? `${reason} Nothing was charged for this attempt; you can try again.`
            : "Checkout closed. If you finished paying, the payment will appear in your membership shortly.",
        );
        return;
      }
      // The server checks the signature and asks Razorpay; the payment screen shows the result.
      await api.billing
        .verify({
          paymentId: order.paymentId,
          razorpayOrderId: result.razorpay_order_id,
          razorpayPaymentId: result.razorpay_payment_id,
          razorpaySignature: result.razorpay_signature,
        })
        .catch(() => undefined);
      router.replace({
        pathname: "/membership/[paymentId]",
        params: { paymentId: order.paymentId },
      });
    } catch (error) {
      const d = describeError(error);
      setMessage(paymentId ? d.description : `${d.title}. ${d.description}`);
    } finally {
      setBusy(false);
    }
  }, []);

  return { pay, busy, message };
}
