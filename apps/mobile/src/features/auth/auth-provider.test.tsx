import { ApiError } from "@repo/api-client";
import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import * as SecureStore from "expo-secure-store";
import { Text } from "react-native";
import { act } from "react";
import { unregisterFromPush } from "@/features/notifications/push";
import { api, setUnauthenticatedHandler } from "@/lib/api";
import { Button } from "@/components/ui";
import { saveSessionToken } from "@/lib/session";
import { AuthProvider, useAuth } from "./auth-provider";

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
  api: { auth: { session: jest.fn(), signIn: jest.fn(), signOut: jest.fn() } },
  setUnauthenticatedHandler: jest.fn(),
}));
jest.mock("@/features/notifications/push", () => ({
  unregisterFromPush: jest.fn(async () => undefined),
}));

const session = {
  user: {
    id: "6f1d7c2e-9a3b-4c5d-8e7f-0a1b2c3d4e5f",
    name: "Ananya Rao",
    email: "ananya@example.com",
    emailVerified: true,
    role: "student" as const,
    status: "active" as const,
  },
  permissions: [],
  expiresAt: "2026-12-30T00:00:00.000Z",
};

function Probe() {
  const { state, signIn, signOut } = useAuth();
  return (
    <>
      <Text>{state.status === "signedIn" ? `in:${state.session.user.name}` : state.status}</Text>
      <Button label="Sign in" onPress={() => signIn("ananya@example.com", "pw").catch(() => {})} />
      <Button label="Sign out" onPress={signOut} />
    </>
  );
}

describe("AuthProvider", () => {
  it("stores the bearer token in secure storage on sign-in and clears it on sign-out", async () => {
    jest.mocked(api.auth.signIn).mockResolvedValue({ ...session, token: "signed-token" } as never);
    jest.mocked(api.auth.signOut).mockResolvedValue({ message: "ok" } as never);
    const user = userEvent.setup();
    await render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText("signedOut")).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("in:Ananya Rao")).toBeOnTheScreen();
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith(
      "session.token",
      "signed-token",
      expect.objectContaining({ keychainAccessible: "when-unlocked-this-device-only" }),
    );

    await user.press(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("signedOut")).toBeOnTheScreen();
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("session.token", expect.anything());
  });

  it("drops a stored token the server no longer accepts", async () => {
    await saveSessionToken("old-token");
    jest
      .mocked(api.auth.session)
      .mockRejectedValue(new ApiError({ code: "UNAUTHENTICATED", message: "x", status: 401 }));
    await render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    expect(await screen.findByText("signedOut")).toBeOnTheScreen();
    await waitFor(() =>
      expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith("session.token", expect.anything()),
    );
  });

  it("unregisters push before ending the server session", async () => {
    const order: string[] = [];
    jest.mocked(unregisterFromPush).mockImplementation(async () => void order.push("push"));
    jest.mocked(api.auth.signIn).mockResolvedValue({ ...session, token: "signed-token" } as never);
    jest.mocked(api.auth.signOut).mockImplementation(async () => {
      order.push("signOut");
      return { message: "ok" } as never;
    });
    const user = userEvent.setup();
    await render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await user.press(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("in:Ananya Rao")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByText("signedOut")).toBeOnTheScreen();
    expect(order).toEqual(["push", "signOut"]);
  });

  it("returns to signed out when the API reports the session ended", async () => {
    jest.mocked(api.auth.signIn).mockResolvedValue({ ...session, token: "signed-token" } as never);
    const user = userEvent.setup();
    await render(
      <AuthProvider>
        <Probe />
      </AuthProvider>,
    );
    await user.press(await screen.findByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("in:Ananya Rao")).toBeOnTheScreen();

    const handler = jest.mocked(setUnauthenticatedHandler).mock.calls.at(-1)?.[0];
    expect(handler).toEqual(expect.any(Function));
    await act(async () => handler?.());
    expect(await screen.findByText("signedOut")).toBeOnTheScreen();
  });
});
