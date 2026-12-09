import { render, screen } from "@testing-library/react-native";
import { StatusBadge } from "./status-badge";

describe("StatusBadge", () => {
  it.each([
    ["live", "Live now"],
    ["past_due", "Past due"],
    ["active", "Active"],
  ])("labels %s as %s so status is never colour alone", async (status, label) => {
    await render(<StatusBadge status={status} />);
    expect(screen.getByText(label)).toBeOnTheScreen();
  });
});
