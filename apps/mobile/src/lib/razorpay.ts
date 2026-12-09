/** What Razorpay Checkout hands back after a payment; the server verifies it. */
export interface RazorpaySuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

export interface RazorpayOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  notes: Record<string, string>;
  theme: { color: string };
  retry: { enabled: boolean };
}

type Checkout = { open(options: object): Promise<unknown> };

/**
 * Razorpay's native Checkout module, loaded on first use: a build without it (Expo Go) then
 * fails only at checkout instead of at launch. Null when the native module is missing.
 */
export function loadRazorpayCheckout(): Checkout | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("react-native-razorpay") as { default?: Checkout };
    return mod.default ?? null;
  } catch {
    return null;
  }
}

/**
 * Opens Razorpay's native Checkout (react-native-razorpay). Resolves with the payment result or
 * rejects when the student closes it or the payment fails. Only the public key id is used here;
 * the order and amount come from the server.
 */
export function openRazorpayCheckout(
  checkout: Checkout,
  options: RazorpayOptions,
): Promise<RazorpaySuccess> {
  return checkout.open(options) as Promise<RazorpaySuccess>;
}
