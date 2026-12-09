import { act, screen, userEvent } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { renderInApp } from "@/testing/render-in-app";
import { PlanEditor } from "./catalog/plan-form";
import { describeAction } from "./insight/audit-log";
import { GrantForm } from "./memberships/grant-form";
import { MembershipList } from "./memberships/membership-list";

jest.mock("@/lib/api", () => ({
  api: {
    admin: { listUsers: jest.fn() },
    adminBilling: {
      plans: jest.fn(),
      addons: jest.fn(),
      grant: jest.fn(),
      createPlan: jest.fn(),
      subscriptions: jest.fn(),
      extend: jest.fn(),
    },
  },
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));
jest.mock("@/features/system/use-foreground", () => ({ useOnRefocus: jest.fn() }));

const PLAN = "77777777-7777-4777-8777-777777777777";
const STUDENT = "66666666-6666-4666-8666-666666666666";
const plan = {
  id: PLAN,
  code: "quarterly",
  name: "Quarterly",
  description: "",
  durationMonths: 3,
  pricePaise: 399_900,
  currency: "INR",
  entitlements: ["live.base" as const],
  features: [],
  highlighted: false,
  sortOrder: 0,
  active: true,
  activeCount: 0,
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
};
const student = {
  id: STUDENT,
  name: "Meera",
  email: "meera@example.com",
  emailVerified: true,
  role: "student" as const,
  status: "active" as const,
  invitePending: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  lastActiveAt: null,
};

describe("GrantForm", () => {
  beforeEach(() => jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] }));
  afterEach(() => jest.useRealTimers());

  it("gives a plan to the chosen student with the reason", async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    jest.mocked(api.adminBilling.plans).mockResolvedValue([plan]);
    jest.mocked(api.adminBilling.addons).mockResolvedValue([]);
    jest
      .mocked(api.admin.listUsers)
      .mockResolvedValue({ data: [student], page: { nextCursor: null } } as never);
    jest.mocked(api.adminBilling.grant).mockResolvedValue({ items: [] });
    await renderInApp(<GrantForm />);
    await user.type(await screen.findByTestId("grant-search"), "mee");
    await act(() => jest.advanceTimersByTimeAsync(400));
    await user.press(await screen.findByTestId(`grant-student-${STUDENT}`));
    await user.press(screen.getByTestId("grant-plan"));
    await user.press(screen.getByTestId(`grant-plan-${PLAN}`));
    await user.press(screen.getByTestId("grant-save"));
    expect(api.admin.listUsers).toHaveBeenLastCalledWith({ role: "student", q: "mee", limit: 8 });
    expect(api.adminBilling.grant).toHaveBeenCalledWith({
      studentId: STUDENT,
      planId: PLAN,
      months: undefined,
      addonIds: [],
      reason: "Paid directly",
    });
    expect(await screen.findByText("Meera now has Quarterly.")).toBeOnTheScreen();
  });
});

describe("MembershipList", () => {
  it("extends a plan by the chosen days, with a reason", async () => {
    const user = userEvent.setup();
    const item = {
      id: "88888888-8888-4888-8888-888888888888",
      kind: "plan" as const,
      refId: PLAN,
      code: "quarterly",
      name: "Quarterly",
      status: "active" as const,
      startsAt: "2026-11-01T00:00:00.000Z",
      endsAt: "2027-02-01T00:00:00.000Z",
      graceUntil: null,
      source: "complimentary" as const,
      unitPricePaise: 0,
      parentItemId: null,
      student: { id: STUDENT, name: "Meera", email: "meera@example.com" },
      subscriptionId: "99999999-9999-4999-8999-999999999999",
      createdAt: "2026-11-01T00:00:00.000Z",
    };
    jest
      .mocked(api.adminBilling.subscriptions)
      .mockResolvedValue({ data: [item], page: { nextCursor: null } } as never);
    jest.mocked(api.adminBilling.extend).mockResolvedValue({ items: [] });
    await renderInApp(<MembershipList />);
    await user.press(await screen.findByTestId(`membership-${item.id}`));
    await user.press(screen.getByTestId("membership-extend-14"));
    await user.type(screen.getByTestId("membership-extend-reason"), "Missed classes while ill");
    await user.press(screen.getByTestId("membership-extend-confirm"));
    expect(api.adminBilling.extend).toHaveBeenCalledWith(item.id, {
      days: 14,
      reason: "Missed classes while ill",
    });
  });
});

describe("PlanEditor", () => {
  it("creates a plan with live classes always included, price in paise", async () => {
    const user = userEvent.setup();
    jest.mocked(api.adminBilling.createPlan).mockResolvedValue(plan);
    await renderInApp(<PlanEditor />);
    await user.type(await screen.findByTestId("plan-code"), "Monthly");
    await user.type(screen.getByTestId("plan-name"), "Monthly");
    await user.press(screen.getByTestId("plan-months-1"));
    await user.type(screen.getByTestId("plan-price"), "1499");
    await user.press(screen.getByTestId("plan-save"));
    expect(api.adminBilling.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({
        code: "monthly",
        name: "Monthly",
        durationMonths: 1,
        pricePaise: 149_900,
        entitlements: ["live.base"],
        active: true,
      }),
    );
  });
});

describe("describeAction", () => {
  it("turns an audit action into words", () => {
    expect(describeAction("user.role_changed")).toBe("User role changed");
  });
});
