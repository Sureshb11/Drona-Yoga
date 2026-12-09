import { act } from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { PaymentDetailView } from "./payment-detail";

jest.mock("@/lib/api", () => ({ api: { billing: { payment: jest.fn() } } }));

const base = {
  id: "41111111-1111-4111-8111-111111111111",
  receiptNumber: "RCPT-2026-00042",
  amountPaise: 399_900,
  refundedPaise: 0,
  currency: "INR",
  method: null,
  lines: [
    {
      kind: "plan" as const,
      refId: "21111111-1111-4111-8111-111111111111",
      code: "quarterly",
      name: "Quarterly",
      amountPaise: 399_900,
      detail: "3 months",
    },
  ],
  failureReason: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  capturedAt: null,
  receipt: null,
};

describe("PaymentDetailView", () => {
  beforeEach(() => jest.clearAllMocks());

  it("does not show a pending payment as paid, and re-checks with the server", async () => {
    jest
      .mocked(api.billing.payment)
      .mockResolvedValueOnce({ ...base, status: "pending" })
      .mockResolvedValueOnce({
        ...base,
        status: "captured",
        method: "upi",
        capturedAt: "2026-11-01T00:00:10.000Z",
        receipt: {
          issuer: "Studio",
          receiptNumber: base.receiptNumber,
          issuedAt: "2026-11-01T00:00:10.000Z",
          billedTo: { name: "Asha", email: "asha@example.com" },
          lines: base.lines,
          totalPaise: base.amountPaise,
          refundedPaise: 0,
          currency: "INR",
          method: "upi",
          providerPaymentId: "pay_Test12345678",
          periods: [
            {
              name: "Quarterly",
              startsAt: "2026-11-01T00:00:00.000Z",
              endsAt: "2027-02-01T00:00:00.000Z",
            },
          ],
          taxNote: "Prices include GST.",
        },
      });
    await render(<PaymentDetailView paymentId={base.id} />);

    expect(await screen.findByText(/Access starts only after it is verified/)).toBeOnTheScreen();
    expect(screen.queryByText("Receipt")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Check again" }));
    expect(await screen.findByText("Receipt")).toBeOnTheScreen();
    expect(screen.getByText(/pay_Test12345678/)).toBeOnTheScreen();
    expect(screen.getByText("Prices include GST.")).toBeOnTheScreen();
    expect(api.billing.payment).toHaveBeenCalledTimes(2);
  });

  it("keeps asking the server while the payment is pending", async () => {
    jest.useFakeTimers();
    jest
      .mocked(api.billing.payment)
      .mockResolvedValueOnce({ ...base, status: "pending" })
      .mockResolvedValueOnce({ ...base, status: "failed", failureReason: "The bank declined it." });
    await render(<PaymentDetailView paymentId={base.id} />);
    expect(await screen.findByText(/Access starts only after it is verified/)).toBeOnTheScreen();

    await act(async () => {
      jest.advanceTimersByTime(3_000);
    });
    expect(await screen.findByText("The bank declined it.")).toBeOnTheScreen();
    expect(api.billing.payment).toHaveBeenCalledTimes(2);
    jest.useRealTimers();
  });
});
