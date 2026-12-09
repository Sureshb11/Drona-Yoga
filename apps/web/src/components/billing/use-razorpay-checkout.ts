"use client";

import type { CheckoutRequest } from "@repo/contracts";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toFormFailure } from "@/components/forms/api-error";
import { api } from "@/lib/api";
import { brand } from "@/lib/brand";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open(): void;
  on(
    event: "payment.failed",
    handler: (response: { error: { description?: string } }) => void,
  ): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Loads Razorpay Checkout once, on first use (no npm dependency, nothing on other pages). */
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      scriptPromise = null;
      reject(new Error("checkout script failed"));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

/**
 * Pays for a plan and/or add-ons with Razorpay Checkout. The server creates the order and prices
 * it; Checkout's success callback only hands the result to the server to verify. Then the payment
 * page shows the server's answer (it polls until Razorpay confirms the capture).
 */
export function useRazorpayCheckout() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const pay = useCallback(
    async (input: CheckoutRequest) => {
      setBusy(true);
      setMessage(null);
      try {
        await loadCheckout().catch(() => {
          throw new Error("checkout-unavailable");
        });
        // One key per attempt: a retried request returns the same order instead of a new one.
        const order = await api.billing.createOrder(input, crypto.randomUUID());
        const Razorpay = window.Razorpay;
        if (!Razorpay) throw new Error("checkout-unavailable");
        await new Promise<void>((resolve) => {
          let handedOver = false;
          const checkout = new Razorpay({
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
            modal: {
              confirm_close: true,
              ondismiss: () => {
                if (handedOver) return;
                void api.billing.cancel(order.paymentId).catch(() => undefined);
                setMessage(
                  "Checkout closed. If you finished paying, the payment will appear in your payment history shortly.",
                );
                resolve();
              },
            },
            handler: (response: RazorpaySuccess) => {
              handedOver = true;
              // The server checks the signature and asks Razorpay; the status page shows the result.
              void api.billing
                .verify({
                  paymentId: order.paymentId,
                  razorpayOrderId: response.razorpay_order_id,
                  razorpayPaymentId: response.razorpay_payment_id,
                  razorpaySignature: response.razorpay_signature,
                })
                .catch(() => undefined)
                .finally(() => {
                  router.push(`/student/payments/${order.paymentId}`);
                  resolve();
                });
            },
          });
          checkout.on("payment.failed", (response) => {
            setMessage(
              `${response.error.description ?? "The payment didn't go through."} You can try again in the checkout window.`,
            );
          });
          checkout.open();
        });
      } catch (error) {
        setMessage(
          error instanceof Error && error.message === "checkout-unavailable"
            ? "We couldn't load the payment window. Check your connection or disable blockers for this site, then try again."
            : toFormFailure(error).message,
        );
      } finally {
        setBusy(false);
      }
    },
    [router],
  );

  return { pay, busy, message };
}
