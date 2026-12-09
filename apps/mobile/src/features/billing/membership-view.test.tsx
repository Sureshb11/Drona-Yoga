import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { api } from "@/lib/api";
import { MembershipView } from "./membership-view";

jest.mock("@/lib/api", () => ({
  api: { billing: { membership: jest.fn(), payments: jest.fn() } },
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  useNavigation: () => ({ addListener: () => () => undefined }),
}));
jest.mock("./checkout-flag", () => ({
  get checkoutEnabled() {
    return mockCheckout.enabled;
  },
}));
const mockCheckout = { enabled: true };

const item = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "plan" as const,
  refId: "21111111-1111-4111-8111-111111111111",
  code: "quarterly",
  name: "Quarterly",
  status: "active" as const,
  startsAt: "2026-11-01T00:00:00.000Z",
  endsAt: "2027-02-01T00:00:00.000Z",
  graceUntil: null,
  source: "purchase" as const,
  unitPricePaise: 399_900,
  parentItemId: null,
};

const membership = {
  state: "active" as const,
  current: item,
  upcoming: [],
  addons: [
    {
      ...item,
      id: "31111111-1111-4111-8111-111111111111",
      kind: "addon" as const,
      code: "recordings",
      name: "Recorded Class Access",
      parentItemId: item.id,
    },
  ],
  entitlements: ["live.base" as const],
  daysLeft: 55,
  nextPlanStartsAt: item.endsAt,
  eligibleAddons: [],
  serverTime: "2026-12-08T00:00:00.000Z",
};

const payment = {
  id: "41111111-1111-4111-8111-111111111111",
  receiptNumber: "RCPT-2026-00042",
  amountPaise: 399_900,
  refundedPaise: 0,
  currency: "INR",
  status: "captured" as const,
  method: "upi" as const,
  lines: [
    {
      kind: "plan" as const,
      refId: item.refId,
      code: "quarterly",
      name: "Quarterly",
      amountPaise: 399_900,
      detail: "3 months",
    },
  ],
  failureReason: null,
  createdAt: "2026-11-01T00:00:00.000Z",
  capturedAt: "2026-11-01T00:00:10.000Z",
};

describe("MembershipView", () => {
  beforeEach(() => jest.clearAllMocks());

  it("shows the server's membership status, add-ons and receipts", async () => {
    jest.mocked(api.billing.membership).mockResolvedValue(membership);
    jest.mocked(api.billing.payments).mockResolvedValue({
      data: [payment],
      page: { nextCursor: null },
    });
    await render(<MembershipView />);

    expect(await screen.findByTestId("membership-state")).toHaveTextContent("Active");
    expect(screen.getByText("55 days left")).toBeOnTheScreen();
    expect(screen.getByText("Recorded Class Access")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: /RCPT-2026-00042/ }));
    expect(router.push).toHaveBeenCalledWith({
      pathname: "/membership/[paymentId]",
      params: { paymentId: payment.id },
    });
  });

  it("offers plans to a student without a membership", async () => {
    jest.mocked(api.billing.membership).mockResolvedValue({
      ...membership,
      state: "none",
      current: null,
      addons: [],
      entitlements: [],
      daysLeft: null,
    });
    jest.mocked(api.billing.payments).mockResolvedValue({ data: [], page: { nextCursor: null } });
    await render(<MembershipView />);

    expect(await screen.findByTestId("membership-state")).toHaveTextContent("No membership yet");
    expect(screen.getByText("No payments yet")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Choose a plan" }));
    expect(router.push).toHaveBeenCalledWith("/membership/plans");
  });

  it("offers no purchase in a build with in-app checkout off", async () => {
    mockCheckout.enabled = false;
    jest
      .mocked(api.billing.membership)
      .mockResolvedValue({ ...membership, state: "none", current: null });
    jest.mocked(api.billing.payments).mockResolvedValue({ data: [], page: { nextCursor: null } });
    await render(<MembershipView />);

    expect(await screen.findByTestId("membership-state")).toHaveTextContent("No membership yet");
    expect(screen.queryByTestId("membership-plans")).toBeNull();
    expect(screen.getByText("Plans are available on our website.")).toBeOnTheScreen();
    mockCheckout.enabled = true;
  });
});
