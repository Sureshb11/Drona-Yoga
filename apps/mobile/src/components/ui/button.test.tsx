import { render, screen, userEvent } from "@testing-library/react-native";
import { Button } from "./button";

describe("Button", () => {
  it("exposes its label as an accessible button and fires onPress", async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Join class" onPress={onPress} />);

    const button = screen.getByRole("button", { name: "Join class" });
    expect(button).toBeEnabled();
    await user.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("is announced as disabled and ignores presses when disabled", async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Join class" disabled onPress={onPress} />);

    const button = screen.getByRole("button", { name: "Join class" });
    expect(button).toBeDisabled();
    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });

  it("is announced as busy and blocks presses while loading", async () => {
    const onPress = jest.fn();
    const user = userEvent.setup();
    await render(<Button label="Pay now" loading onPress={onPress} />);

    const button = screen.getByRole("button", { name: "Pay now" });
    expect(button).toBeBusy();
    expect(button).toBeDisabled();
    await user.press(button);
    expect(onPress).not.toHaveBeenCalled();
  });
});
