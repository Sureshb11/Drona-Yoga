import { act, render, screen, userEvent } from "@testing-library/react-native";
import { createLocalVideoTrack } from "livekit-client";
import { Linking } from "react-native";
import { CameraPreview } from "./camera-preview";
import { requestDeviceAccess } from "./device-permissions";

jest.mock("./livekit-globals", () => ({}));
jest.mock("./device-permissions", () => ({ requestDeviceAccess: jest.fn() }));
jest.mock("livekit-client", () => ({
  createLocalVideoTrack: jest.fn(),
  VideoPresets: { h540: { resolution: { width: 960, height: 540 } } },
}));
jest.mock("@livekit/react-native-webrtc", () => ({
  RTCView: (props: { streamURL: string; testID?: string }) => {
    const { Text } = jest.requireActual<typeof import("react-native")>("react-native");
    return <Text testID={props.testID}>{props.streamURL}</Text>;
  },
}));
// The lobby is always focused in these tests: run the focus effect as a plain effect.
jest.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));

function fakeTrack() {
  return { stop: jest.fn(), mediaStream: { toURL: () => "stream-1" } };
}

beforeEach(() => jest.clearAllMocks());

describe("CameraPreview", () => {
  it("shows the local camera without publishing it, and stops it when the lobby goes", async () => {
    const track = fakeTrack();
    jest.mocked(requestDeviceAccess).mockResolvedValue({ camera: true, microphone: false });
    jest.mocked(createLocalVideoTrack).mockResolvedValue(track as never);
    const view = await render(<CameraPreview />);

    expect(await screen.findByTestId("camera-preview")).toHaveTextContent("stream-1");
    // Only the camera is asked for: the microphone choice waits for the join.
    expect(requestDeviceAccess).toHaveBeenCalledWith({ camera: true, microphone: false });
    expect(track.stop).not.toHaveBeenCalled();
    await act(async () => view.unmount());
    expect(track.stop).toHaveBeenCalledTimes(1);
  });

  it("explains a refused camera and offers the system settings", async () => {
    jest.mocked(requestDeviceAccess).mockResolvedValue({ camera: false, microphone: false });
    const settings = jest.spyOn(Linking, "openSettings").mockResolvedValue();
    await render(<CameraPreview />);

    expect(await screen.findByText(/Camera access is off/)).toBeOnTheScreen();
    expect(createLocalVideoTrack).not.toHaveBeenCalled();
    await userEvent.setup().press(screen.getByRole("button", { name: "Open Settings" }));
    expect(settings).toHaveBeenCalled();
  });

  it("treats an iOS refusal at camera start as blocked, and other failures as a retry later", async () => {
    jest.mocked(requestDeviceAccess).mockResolvedValue({ camera: true, microphone: false });
    const refused = Object.assign(new Error("denied"), { name: "NotAllowedError" });
    jest.mocked(createLocalVideoTrack).mockRejectedValueOnce(refused);
    const first = await render(<CameraPreview />);
    expect(await screen.findByText(/Camera access is off/)).toBeOnTheScreen();
    await act(async () => first.unmount());

    jest.mocked(createLocalVideoTrack).mockRejectedValueOnce(new Error("busy"));
    await render(<CameraPreview />);
    expect(await screen.findByText(/couldn't start/)).toBeOnTheScreen();
  });
});
