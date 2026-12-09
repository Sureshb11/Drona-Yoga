import { createApiClient } from "@repo/api-client";
import { env } from "@/env";
import { getSessionToken } from "./session";

let onUnauthenticated: (() => void) | null = null;

/**
 * Called when any request comes back 401 with a token attached (the session expired, was revoked
 * or the account was suspended), so the app can return to sign-in. Set by the AuthProvider.
 */
export function setUnauthenticatedHandler(handler: (() => void) | null): void {
  onUnauthenticated = handler;
}

/**
 * The single API client for the app. All data goes through /api/v1 and its shared contracts;
 * screens never contain business rules. Requests carry the bearer token from secure storage.
 */
export const api = createApiClient({
  baseUrl: env.EXPO_PUBLIC_API_URL,
  headers: { "x-client-platform": "mobile" },
  getAuthToken: getSessionToken,
  onError: (error) => {
    if (error.code !== "UNAUTHENTICATED") return;
    // A wrong password on sign-in is also a 401, but there is no stored token then.
    void getSessionToken().then((token) => {
      if (token) onUnauthenticated?.();
    });
  },
});
