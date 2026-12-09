import { ApiError } from "@repo/api-client";
import type { ClassDetail, ClassJoin, ClassroomPermissions } from "@repo/contracts";
import { act, render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { api } from "@/lib/api";
import { ClassScreen } from "./class-screen";
import { requestDeviceAccess } from "./device-permissions";
import type { RoomExitKind } from "./exits";

jest.mock("@/lib/api", () => ({
  api: {
    classes: { get: jest.fn(), join: jest.fn(), start: jest.fn(), setRecordingConsent: jest.fn() },
  },
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), back: jest.fn() },
}));
jest.mock("@/features/billing/checkout-flag", () => ({ checkoutEnabled: true }));
jest.mock("./device-permissions", () => ({ requestDeviceAccess: jest.fn() }));

// The native LiveKit room is replaced by a stub that exposes how it was opened and lets the
// test end it with a given reason.
const mockRoom: { exit?: (kind: RoomExitKind) => void; props?: Record<string, unknown> } = {};
jest.mock("./room", () => ({
  LiveRoom: (props: { join: { token: string }; onExit: (kind: RoomExitKind) => void }) => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    mockRoom.exit = props.onExit;
    mockRoom.props = props;
    return <Text testID="live-room">{props.join.token}</Text>;
  },
}));

// The camera preview (native WebRTC) is replaced by a marker; camera-preview.test.tsx covers it.
jest.mock("./camera-preview", () => ({
  CameraPreview: () => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Text testID="camera-preview-stub">preview</Text>;
  },
}));

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};
function Insets({ children }: { children: React.ReactNode }) {
  return <SafeAreaProvider initialMetrics={METRICS}>{children}</SafeAreaProvider>;
}

const CLASS = "0190f3a2-7b1c-7d4e-9f00-0000000000c1";

const permissions: ClassroomPermissions = {
  mode: "interactive",
  role: "student",
  canPublishCamera: true,
  canPublishMicrophone: true,
  canScreenShare: false,
  canRaiseHand: true,
  canChat: true,
  layouts: ["speaker", "gallery"],
  canModerate: false,
  canUseAdvancedControls: false,
  canRecord: false,
  maxVideoQuality: "720p",
};

function detail(
  overrides: Partial<ClassDetail> = {},
  access?: ClassDetail["viewer"]["access"],
): ClassDetail {
  return {
    id: CLASS,
    batch: {
      id: "0190f3a2-7b1c-7d4e-9f00-0000000000b1",
      name: "Morning Flow",
      timeZone: "Asia/Kolkata",
    },
    title: "Sun salutations",
    startsAt: "2026-12-08T01:00:00.000Z",
    endsAt: "2026-12-08T02:00:00.000Z",
    mode: "interactive",
    status: "live",
    instructor: null,
    startedAt: "2026-12-08T01:00:00.000Z",
    endedAt: null,
    cancelledReason: null,
    joinOpensAt: "2026-12-08T00:50:00.000Z",
    locked: false,
    recording: { active: false, startedAt: null },
    viewer: {
      role: "student",
      access: access ?? { allowed: true, permissions, limitedBy: null },
      canStart: false,
      canEnd: false,
      recordingConsent: null,
    },
    serverTime: "2026-12-08T01:05:00.000Z",
    ...overrides,
  };
}

const credentials = (token: string): ClassJoin => ({
  serverUrl: "wss://example.livekit.cloud",
  token,
  expiresAt: "2026-12-08T03:00:00.000Z",
  identity: "0190f3a2-7b1c-7d4e-9f00-0000000000a1",
  permissions,
  limitedBy: null,
  class: detail(),
});

describe("ClassScreen", () => {
  beforeEach(() => {
    jest.mocked(requestDeviceAccess).mockImplementation(async (wanted) => wanted);
  });

  it("explains a denial from the server and offers plans when a purchase would fix it", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(
      detail(
        {},
        {
          allowed: false,
          reason: "SUBSCRIPTION_REQUIRED",
          message: "Your membership has ended.",
        },
      ),
    );
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    expect(await screen.findByText("Your membership has ended.")).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "View plans" })).toBeOnTheScreen();
    expect(screen.queryByTestId("class-join")).toBeNull();
  });

  it("joins with a server token, asking the OS only for devices the server allows", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail());
    jest.mocked(api.classes.join).mockResolvedValue({
      ...credentials("token-1"),
      permissions: { ...permissions, canPublishMicrophone: false },
    });
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    await user.press(await screen.findByTestId("device-microphone"));
    await user.press(screen.getByTestId("class-join"));

    expect(await screen.findByTestId("live-room")).toHaveTextContent("token-1");
    // The student ticked the microphone, but the token doesn't allow it.
    expect(requestDeviceAccess).toHaveBeenCalledWith({ camera: true, microphone: false });
  });

  it("previews the camera only while the student keeps it on and the server allows it", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail());
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    expect(await screen.findByTestId("camera-preview-stub")).toBeOnTheScreen();
    await user.press(screen.getByTestId("device-camera"));
    expect(screen.queryByTestId("camera-preview-stub")).toBeNull();
    expect(screen.getByText("You join with your camera off")).toBeOnTheScreen();
  });

  it("asks for recording consent before a Premium class", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail({ mode: "premium" }));
    jest
      .mocked(api.classes.setRecordingConsent)
      .mockResolvedValue(
        detail({ mode: "premium", viewer: { ...detail().viewer, recordingConsent: "declined" } }),
      );
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });

    expect(await screen.findByTestId("consent-card")).toBeOnTheScreen();
    expect(screen.getByTestId("class-join")).toBeDisabled();
    await user.press(screen.getByTestId("consent-no"));
    expect(api.classes.setRecordingConsent).toHaveBeenCalledWith(CLASS, false);
    expect(screen.queryByTestId("consent-card")).toBeNull();
    expect(screen.getByTestId("class-join")).toBeEnabled();
  });

  it("rejoins once with a fresh token when the connection is lost, then asks the student", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail());
    jest
      .mocked(api.classes.join)
      .mockResolvedValueOnce(credentials("token-1"))
      .mockResolvedValueOnce(credentials("token-2"));
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    await user.press(await screen.findByTestId("class-join"));
    expect(await screen.findByTestId("live-room")).toHaveTextContent("token-1");

    await act(async () => mockRoom.exit?.("connection_lost"));
    expect(await screen.findByTestId("live-room")).toHaveTextContent("token-2");

    await act(async () => mockRoom.exit?.("connection_lost"));
    expect(await screen.findByText("Connection lost")).toBeOnTheScreen();
    expect(screen.getByTestId("class-rejoin")).toBeOnTheScreen();
    expect(api.classes.join).toHaveBeenCalledTimes(2);
  });

  it("lets the server decide after a removal: a refused rejoin shows the removal", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail());
    jest
      .mocked(api.classes.join)
      .mockResolvedValueOnce(credentials("token-1"))
      .mockRejectedValueOnce(
        new ApiError({
          code: "FORBIDDEN",
          message: "Removed",
          status: 403,
          details: { reason: "REMOVED" },
        }),
      );
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    await user.press(await screen.findByTestId("class-join"));
    await screen.findByTestId("live-room");

    await act(async () => mockRoom.exit?.("removed"));
    expect(await screen.findByText("You were removed from this class")).toBeOnTheScreen();
    expect(screen.queryByTestId("class-rejoin")).toBeNull();
  });

  it("shows the end of class without a rejoin", async () => {
    jest.mocked(api.classes.get).mockResolvedValue(detail());
    jest.mocked(api.classes.join).mockResolvedValue(credentials("token-1"));
    const user = userEvent.setup();
    await render(<ClassScreen classId={CLASS} />, { wrapper: Insets });
    await user.press(await screen.findByTestId("class-join"));
    await screen.findByTestId("live-room");

    await act(async () => mockRoom.exit?.("ended"));
    expect(await screen.findByText("This class has ended")).toBeOnTheScreen();
    expect(screen.queryByTestId("class-rejoin")).toBeNull();
  });
});
