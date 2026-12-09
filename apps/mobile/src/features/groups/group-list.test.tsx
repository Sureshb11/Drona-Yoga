import { render, screen } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { GroupList } from "./group-list";

jest.mock("@/lib/api", () => ({ api: { groups: { list: jest.fn() } } }));
jest.mock("expo-router", () => {
  const { useEffect } = jest.requireActual<typeof import("react")>("react");
  return {
    router: { push: jest.fn() },
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const base = {
  batchStatus: "active" as const,
  postingMode: "everyone" as const,
  memberCount: 5,
};

describe("GroupList", () => {
  it("shows unread counts and hides previews of groups that need a subscription", async () => {
    jest.mocked(api.groups.list).mockResolvedValue([
      {
        ...base,
        batchId: "11111111-1111-4111-8111-111111111111",
        name: "Morning Hatha Flow",
        access: "granted",
        unreadCount: 3,
        lastMessage: {
          id: "21111111-1111-4111-8111-111111111111",
          preview: "Mats out!",
          authorName: "Meera Iyer",
          createdAt: new Date().toISOString(),
        },
      },
      {
        ...base,
        batchId: "31111111-1111-4111-8111-111111111111",
        name: "Evening Vinyasa",
        access: "subscription_required",
        unreadCount: 0,
        lastMessage: null,
      },
    ]);
    await render(<GroupList />);

    expect(await screen.findByText("Meera Iyer: Mats out!")).toBeOnTheScreen();
    expect(screen.getByTestId("unread-11111111-1111-4111-8111-111111111111")).toHaveTextContent(
      "3",
    );
    expect(screen.getByText("Subscribe to read and join the conversation")).toBeOnTheScreen();
    expect(
      screen.getByRole("button", { name: /Evening Vinyasa, subscription needed/ }),
    ).toBeOnTheScreen();
  });
});
