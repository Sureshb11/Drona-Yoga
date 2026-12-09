import { render, screen, userEvent } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";
import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { loadRazorpayCheckout, openRazorpayCheckout } from "@/lib/razorpay";
import { newIdempotencyKey, useCheckout } from "./use-checkout";

jest.mock("@/lib/api", () => ({
  api: { billing: { createOrder: jest.fn(), verify: jest.fn(), cancel: jest.fn() } },
}));
jest.mock("@/lib/razorpay", () => ({
  loadRazorpayCheckout: jest.fn(() => ({ open: jest.fn() })),
  openRazorpayCheckout: jest.fn(),
}));
jest.mock("expo-router", () => ({ router: { replace: jest.fn() } }));

const PLAN = "0190f3a2-7b1c-7d4e-9f00-000000000001";
const PAYMENT = "0190f3a2-7b1c-7d4e-9f00-000000000002";

const order = {
  paymentId: PAYMENT,
  receiptNumber: "RCP-2026-0001",
  quote: { lines: [], totalPaise: 449900, currency: "INR", renewal: false },
  razorpay: {
    keyId: "rzp_test_abc123",
    orderId: "order_ABC123456",
    amountPaise: 449900,
    currency: "INR",
    description: "Quarterly membership",
    prefill: { name: "Asha", email: "asha@example.com" },
  },
};

function Probe() {
  const { pay, message } = useCheckout();
  return (
    <>
      <Button label="Pay" onPress={() => void pay({ planId: PLAN, addonIds: [] })} />
      {message ? <Text>{message}</Text> : null}
    </>
  );
}

describe("useCheckout", () => {
  it("opens Checkout for the server's order and hands the result to the server to verify", async () => {
    jest.mocked(api.billing.createOrder).mockResolvedValue(order as never);
    jest.mocked(api.billing.verify).mockResolvedValue({} as never);
    jest.mocked(openRazorpayCheckout).mockResolvedValue({
      razorpay_order_id: "order_ABC123456",
      razorpay_payment_id: "pay_XYZ987654",
      razorpay_signature: "a".repeat(64),
    });
    const user = userEvent.setup();
    await render(<Probe />);
    await user.press(screen.getByRole("button", { name: "Pay" }));

    expect(api.billing.createOrder).toHaveBeenCalledWith(
      { planId: PLAN, addonIds: [] },
      expect.stringMatching(/^[0-9a-f-]{36}$/),
    );
    expect(openRazorpayCheckout).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        key: "rzp_test_abc123",
        order_id: "order_ABC123456",
        amount: 449900,
      }),
    );
    expect(api.billing.verify).toHaveBeenCalledWith({
      paymentId: PAYMENT,
      razorpayOrderId: "order_ABC123456",
      razorpayPaymentId: "pay_XYZ987654",
      razorpaySignature: "a".repeat(64),
    });
    // The app shows the server's verdict; it never marks the payment paid itself.
    expect(router.replace).toHaveBeenCalledWith({
      pathname: "/membership/[paymentId]",
      params: { paymentId: PAYMENT },
    });
    expect(api.billing.cancel).not.toHaveBeenCalled();
  });

  it("releases the order when Checkout is closed without paying", async () => {
    jest.mocked(api.billing.createOrder).mockResolvedValue(order as never);
    jest.mocked(api.billing.cancel).mockResolvedValue({} as never);
    jest
      .mocked(openRazorpayCheckout)
      .mockRejectedValue({ code: 0, description: "Payment cancelled by user" });
    const user = userEvent.setup();
    await render(<Probe />);
    await user.press(screen.getByRole("button", { name: "Pay" }));

    expect(await screen.findByText(/Checkout closed/)).toBeOnTheScreen();
    expect(api.billing.cancel).toHaveBeenCalledWith(PAYMENT);
    expect(api.billing.verify).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("shows Razorpay's reason when a payment fails", async () => {
    jest.mocked(api.billing.createOrder).mockResolvedValue(order as never);
    jest.mocked(api.billing.cancel).mockResolvedValue({} as never);
    jest
      .mocked(openRazorpayCheckout)
      .mockRejectedValue(JSON.stringify({ code: 2, description: "Your bank declined it." }));
    const user = userEvent.setup();
    await render(<Probe />);
    await user.press(screen.getByRole("button", { name: "Pay" }));

    expect(await screen.findByText(/Your bank declined it\./)).toBeOnTheScreen();
    expect(api.billing.verify).not.toHaveBeenCalled();
  });

  it("creates no order when the build has no Checkout module", async () => {
    jest.mocked(loadRazorpayCheckout).mockReturnValueOnce(null);
    const user = userEvent.setup();
    await render(<Probe />);
    await user.press(screen.getByRole("button", { name: "Pay" }));

    expect(await screen.findByText(/Payments aren't available/)).toBeOnTheScreen();
    expect(api.billing.createOrder).not.toHaveBeenCalled();
  });

  it("makes a new idempotency key per attempt", () => {
    expect(newIdempotencyKey()).not.toBe(newIdempotencyKey());
  });
});
