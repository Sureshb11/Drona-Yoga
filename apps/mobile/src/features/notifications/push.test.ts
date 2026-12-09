import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { api } from "@/lib/api";
import { registerForPush, unregisterFromPush } from "./push";

jest.mock("expo-device", () => ({
  __esModule: true,
  isDevice: true,
  modelName: "Pixel 8",
  deviceName: "Asha's phone",
}));
const mockDevice = jest.requireMock<{ isDevice: boolean }>("expo-device");
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { expoConfig: { version: "0.1.0", extra: { eas: { projectId: "proj-123" } } } },
}));
jest.mock("expo-notifications", () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  AndroidImportance: { HIGH: 4 },
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  getExpoPushTokenAsync: jest.fn(),
}));
jest.mock("expo-secure-store", () => {
  const store = new Map<string, string>();
  return {
    WHEN_UNLOCKED_THIS_DEVICE_ONLY: "when-unlocked-this-device-only",
    getItemAsync: jest.fn(async (key: string) => store.get(key) ?? null),
    setItemAsync: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    deleteItemAsync: jest.fn(async (key: string) => void store.delete(key)),
  };
});
jest.mock("@/lib/api", () => ({
  api: { notifications: { registerDevice: jest.fn(), unregisterDevice: jest.fn() } },
}));

const TOKEN = "ExponentPushToken[abcdefghij123456]";

describe("push registration", () => {
  beforeEach(() => {
    mockDevice.isDevice = true;
    jest
      .mocked(Notifications.getExpoPushTokenAsync)
      .mockResolvedValue({ type: "expo", data: TOKEN });
  });

  it("registers the device for the session without the user-set device name", async () => {
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue({ status: "granted" } as never);
    await expect(registerForPush()).resolves.toEqual({ status: "registered" });
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: "proj-123" });
    expect(api.notifications.registerDevice).toHaveBeenCalledWith(
      expect.objectContaining({ token: TOKEN, deviceName: "Pixel 8", appVersion: "0.1.0" }),
    );
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("push.token", TOKEN, expect.anything());
  });

  it("registers nothing when the person declines", async () => {
    jest
      .mocked(Notifications.getPermissionsAsync)
      .mockResolvedValue({ status: "undetermined" } as never);
    jest
      .mocked(Notifications.requestPermissionsAsync)
      .mockResolvedValue({ status: "denied" } as never);
    await expect(registerForPush()).resolves.toEqual({ status: "denied" });
    expect(api.notifications.registerDevice).not.toHaveBeenCalled();
  });

  it("skips simulators, which can't receive push", async () => {
    mockDevice.isDevice = false;
    await expect(registerForPush()).resolves.toMatchObject({ status: "unavailable" });
    expect(Notifications.getPermissionsAsync).not.toHaveBeenCalled();
  });

  it("unregisters the stored token and forgets it", async () => {
    await SecureStore.setItemAsync("push.token", TOKEN);
    jest.mocked(api.notifications.unregisterDevice).mockResolvedValue({ removed: true });
    await unregisterFromPush();
    expect(api.notifications.unregisterDevice).toHaveBeenCalledWith(TOKEN);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("push.token", expect.anything());
  });
});
