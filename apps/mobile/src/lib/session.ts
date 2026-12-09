import * as SecureStore from "expo-secure-store";

/**
 * The session bearer token, kept in the platform keychain / keystore (never AsyncStorage) and
 * readable only while the device is unlocked, on this device only (no backup or sync).
 * A memory copy avoids a keychain read on every request.
 */
const KEY = "session.token";
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

let cached: string | null | undefined;

export async function getSessionToken(): Promise<string | null> {
  if (cached === undefined) cached = await SecureStore.getItemAsync(KEY, OPTIONS);
  return cached;
}

export async function saveSessionToken(token: string): Promise<void> {
  cached = token;
  await SecureStore.setItemAsync(KEY, token, OPTIONS);
}

export async function clearSessionToken(): Promise<void> {
  cached = null;
  await SecureStore.deleteItemAsync(KEY, OPTIONS);
}
