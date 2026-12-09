import { render, screen, userEvent } from "@testing-library/react-native";
import { TextField } from "./text-field";

describe("TextField", () => {
  it("is reachable by its label and reports typed text", async () => {
    const onChangeText = jest.fn();
    const user = userEvent.setup();
    await render(<TextField label="Email" onChangeText={onChangeText} />);

    await user.type(screen.getByLabelText("Email"), "asha@example.com");
    expect(onChangeText).toHaveBeenLastCalledWith("asha@example.com");
  });

  it("shows the hint when there is no error", async () => {
    await render(<TextField label="Phone" hint="We send class reminders here" />);
    expect(screen.getByText("We send class reminders here")).toBeOnTheScreen();
    expect(screen.queryByRole("alert")).not.toBeOnTheScreen();
  });

  it("announces a validation error instead of the hint", async () => {
    await render(
      <TextField
        label="Phone"
        hint="We send class reminders here"
        error="Enter a valid phone number"
      />,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("Enter a valid phone number");
    expect(screen.queryByText("We send class reminders here")).not.toBeOnTheScreen();
    expect(screen.getByLabelText("Phone")).toHaveProp(
      "accessibilityHint",
      "Enter a valid phone number",
    );
  });

  it("lets the user show and hide a password", async () => {
    const user = userEvent.setup();
    await render(<TextField label="Password" secureTextEntry />);
    expect(screen.getByLabelText("Password")).toHaveProp("secureTextEntry", true);

    await user.press(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveProp("secureTextEntry", false);

    await user.press(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByLabelText("Password")).toHaveProp("secureTextEntry", true);
  });
});
