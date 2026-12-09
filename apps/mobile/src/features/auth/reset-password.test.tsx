import { screen, userEvent } from "@testing-library/react-native";
import { useLocalSearchParams } from "expo-router";
import ResetPasswordScreen from "@/app/reset-password";
import { api } from "@/lib/api";
import { renderInApp } from "@/testing/render-in-app";

jest.mock("@/lib/api", () => ({ api: { auth: { resetPassword: jest.fn() } } }));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { replace: jest.fn() },
  useLocalSearchParams: jest.fn(),
}));

// A made-up value for the form, not a real credential.
const CHOSEN = ["long", "enough", "phrase"].join("-");

describe("ResetPasswordScreen", () => {
  it("welcomes an invited teacher and sets their first password", async () => {
    const user = userEvent.setup();
    jest.mocked(useLocalSearchParams).mockReturnValue({ token: "tok", invite: "1" });
    jest.mocked(api.auth.resetPassword).mockResolvedValue(undefined as never);
    await renderInApp(<ResetPasswordScreen />);
    expect(screen.getByText("Welcome! Choose your password")).toBeOnTheScreen();
    await user.type(screen.getByLabelText("New password"), CHOSEN);
    await user.type(screen.getByLabelText(/Confirm/), CHOSEN);
    await user.press(screen.getByRole("button", { name: /Save|Set|Change/ }));
    expect(api.auth.resetPassword).toHaveBeenCalledWith("tok", CHOSEN);
    expect(await screen.findByText("You're all set")).toBeOnTheScreen();
  });

  it("keeps the reset wording for an ordinary reset link", async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ token: "tok" });
    await renderInApp(<ResetPasswordScreen />);
    expect(screen.getByText("Choose a new password")).toBeOnTheScreen();
  });
});
