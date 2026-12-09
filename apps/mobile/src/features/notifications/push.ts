import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { api } from "@/lib/api";

/**
 * Push notifications through Expo's push service (D-27). The server ties each device token to the
 * signed-in session and stops pushing when that session ends; the app also unregisters on
 * sign-out so a shared device goes quiet at once.
 */

const STORE_KEY = "push.token";
const STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

// Show notifications that arrive while the app is open, like the system does in the background.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export type PushRegistration =
  { status: "registered" } | { status: "denied" } | { status: "unavailable"; reason: string };

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/**
 * Asks for permission (once; the OS remembers the answer), gets this device's Expo push token
 * and registers it for the current session. Safe to call on every start.
 */
export async function registerForPush(): Promise<PushRegistration> {
  if (!Device.isDevice) return { status: "unavailable", reason: "Simulators can't receive push." };
  const id = projectId();
  if (!id)
    return { status: "unavailable", reason: "No EAS project is configured (EAS_PROJECT_ID)." };

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Classes and messages",
      // Re-exported through `export *` from a .types module, which import/namespace can't follow.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
    });
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted") ({ status } = await Notifications.requestPermissionsAsync());
  if (status !== "granted") return { status: "denied" };

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  await api.notifications.registerDevice({
    token,
    platform: Platform.OS === "ios" ? "ios" : "android",
    // The model ("Pixel 8"), not the user-set device name, which often contains the owner's name.
    deviceName: Device.modelName?.slice(0, 100) ?? undefined,
    appVersion: Constants.expoConfig?.version,
  });
  await SecureStore.setItemAsync(STORE_KEY, token, STORE_OPTIONS);
  return { status: "registered" };
}

/** Removes this device's token from the session. Call before signing out (it needs the session). */
export async function unregisterFromPush(): Promise<void> {
  const token = await SecureStore.getItemAsync(STORE_KEY, STORE_OPTIONS).catch(() => null);
  if (!token) return;
  await api.notifications.unregisterDevice(token).catch(() => undefined);
  await SecureStore.deleteItemAsync(STORE_KEY, STORE_OPTIONS).catch(() => undefined);
}
