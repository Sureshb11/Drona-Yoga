import { ApiError } from "@repo/api-client";
import type { GroupDetail, GroupMessage } from "@repo/contracts";
import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { ChatView } from "./chat-view";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const renderChat = () =>
  render(
    <SafeAreaProvider initialMetrics={METRICS}>
      <ChatView batchId={BATCH} />
    </SafeAreaProvider>,
  );

jest.mock("@/lib/api", () => ({
  api: {
    authHeaders: jest.fn(async () => ({ authorization: "Bearer t" })),
    resolveUrl: (path: string) => `https://api.test${path}`,
    groups: {
      detail: jest.fn(),
      messages: jest.fn(),
      // The long poll never answers during a test.
      updates: jest.fn(() => new Promise(() => {})),
      markRead: jest.fn(async () => ({ lastReadAt: new Date().toISOString() })),
      post: jest.fn(),
      remove: jest.fn(),
      upload: jest.fn(),
    },
  },
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  Link: ({ children }: { children: React.ReactNode }) => children,
  router: { back: jest.fn() },
}));
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
  UIImagePickerPreferredAssetRepresentationMode: {},
}));
jest.mock("expo-document-picker", () => ({ getDocumentAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ Directory: jest.fn(), File: jest.fn(), Paths: {} }));

const BATCH = "11111111-1111-4111-8111-111111111111";
const now = new Date().toISOString();

const detail = (viewer: Partial<GroupDetail["viewer"]> = {}): GroupDetail => ({
  group: {
    batchId: BATCH,
    name: "Morning Hatha Flow",
    batchStatus: "active",
    access: "granted",
    postingMode: "everyone",
    unreadCount: 0,
    memberCount: 5,
    lastMessage: null,
  },
  timeZone: "Asia/Kolkata",
  viewer: {
    role: "student",
    canPost: true,
    canModerate: false,
    canAnnounce: false,
    mutedUntil: null,
    postingBlockedReason: null,
    ...viewer,
  },
  announcements: [],
  serverTime: now,
});

const message = (id: string, body: string, extra: Partial<GroupMessage> = {}): GroupMessage => ({
  id,
  batchId: BATCH,
  author: { id: "a1111111-1111-4111-8111-111111111111", name: "Meera Iyer", role: "instructor" },
  body,
  replyTo: null,
  attachments: [],
  createdAt: now,
  updatedAt: now,
  deleted: false,
  deletedByModerator: false,
  mine: false,
  ...extra,
});

describe("ChatView", () => {
  it("shows the persisted history and sends a message", async () => {
    jest.mocked(api.groups.detail).mockResolvedValue(detail());
    jest.mocked(api.groups.messages).mockResolvedValue({
      data: [message("b1111111-1111-4111-8111-111111111111", "Welcome to the batch!")],
      page: { nextCursor: null },
    });
    jest
      .mocked(api.groups.post)
      .mockResolvedValue(
        message("c1111111-1111-4111-8111-111111111111", "Thank you!", { mine: true }),
      );
    const user = userEvent.setup();
    await renderChat();

    expect(await screen.findByText("Welcome to the batch!")).toBeOnTheScreen();
    expect(screen.getByText("Teacher")).toBeOnTheScreen();
    await waitFor(() => expect(api.groups.markRead).toHaveBeenCalledWith(BATCH));

    await user.type(screen.getByTestId("composer-input"), "Thank you!");
    await user.press(screen.getByTestId("composer-send"));
    await waitFor(() =>
      expect(api.groups.post).toHaveBeenCalledWith(BATCH, {
        body: "Thank you!",
        replyToId: undefined,
        attachmentIds: [],
      }),
    );
    // Your own bubble carries no author line, like a phone's messages app.
    expect(await screen.findByText("Thank you!")).toBeOnTheScreen();
  });

  it("explains why posting is unavailable instead of showing the composer", async () => {
    jest.mocked(api.groups.detail).mockResolvedValue(
      detail({
        canPost: false,
        postingBlockedReason: "A moderator has muted you in this group.",
        mutedUntil: new Date(Date.now() + 3_600_000).toISOString(),
      }),
    );
    jest.mocked(api.groups.messages).mockResolvedValue({ data: [], page: { nextCursor: null } });
    await renderChat();

    const blocked = await screen.findByTestId("posting-blocked");
    expect(blocked).toHaveTextContent(/^A moderator has muted you in this group\./);
    expect(blocked).toHaveTextContent(/Muted until /);
    expect(screen.queryByTestId("composer-input")).not.toBeOnTheScreen();
  });

  it("shows deleted messages as tombstones", async () => {
    jest.mocked(api.groups.detail).mockResolvedValue(detail());
    jest.mocked(api.groups.messages).mockResolvedValue({
      data: [
        message("d1111111-1111-4111-8111-111111111111", "", {
          body: null,
          deleted: true,
          deletedByModerator: true,
        }),
      ],
      page: { nextCursor: null },
    });
    await renderChat();
    expect(await screen.findByText("Removed by a moderator")).toBeOnTheScreen();
  });

  it("tells students without a subscription what they need", async () => {
    jest.mocked(api.groups.detail).mockRejectedValue(
      new ApiError({
        code: "SUBSCRIPTION_REQUIRED",
        message: "An active membership is needed to join this group.",
        status: 403,
      }),
    );
    jest.mocked(api.groups.messages).mockResolvedValue({ data: [], page: { nextCursor: null } });
    await renderChat();
    expect(await screen.findByText("A subscription is needed")).toBeOnTheScreen();
    expect(
      screen.getByText("An active membership is needed to join this group."),
    ).toBeOnTheScreen();
  });
});
