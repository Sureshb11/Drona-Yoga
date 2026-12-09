import { render, screen, userEvent } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ActionSheet } from "./sheet";

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 47, left: 0, right: 0, bottom: 34 },
};
const renderInApp = (ui: ReactElement) =>
  render(<SafeAreaProvider initialMetrics={METRICS}>{ui}</SafeAreaProvider>);

describe("ActionSheet", () => {
  it("runs the chosen action and closes", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onSignOut = jest.fn();
    await renderInApp(
      <ActionSheet
        visible
        onClose={onClose}
        title="Sign out?"
        actions={[{ label: "Sign out", destructive: true, onPress: onSignOut }]}
      />,
    );

    expect(screen.getByText("Sign out?")).toBeOnTheScreen();
    await user.press(screen.getByRole("button", { name: "Sign out" }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it("closes without acting on Cancel", async () => {
    const user = userEvent.setup();
    const onClose = jest.fn();
    const onDelete = jest.fn();
    await renderInApp(
      <ActionSheet
        visible
        onClose={onClose}
        actions={[{ label: "Delete", destructive: true, onPress: onDelete }]}
      />,
    );

    await user.press(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
    expect(onDelete).not.toHaveBeenCalled();
  });
});
