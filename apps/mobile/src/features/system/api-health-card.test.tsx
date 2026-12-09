import { ApiError } from "@repo/api-client";
import { render, screen, userEvent } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { ApiHealthCard } from "./api-health-card";

jest.mock("@/lib/api", () => ({ api: { health: jest.fn() } }));
const health = jest.mocked(api.health);

describe("ApiHealthCard", () => {
  it("reports the platform version when the API is reachable", async () => {
    health.mockResolvedValue({
      status: "ok",
      version: "1.4.0",
      time: new Date().toISOString(),
    } as never);
    const user = userEvent.setup();
    await render(<ApiHealthCard />);

    await user.press(screen.getByRole("button", { name: "Check connection" }));
    expect(await screen.findByText("Connected. Platform version 1.4.0.")).toBeOnTheScreen();
    expect(health).toHaveBeenCalledTimes(1);
  });

  it("explains a network failure and offers a retry", async () => {
    health.mockRejectedValue(
      new ApiError({ code: "NETWORK_ERROR", message: "fetch failed", status: 0 }),
    );
    const user = userEvent.setup();
    await render(<ApiHealthCard />);

    await user.press(screen.getByRole("button", { name: "Check connection" }));
    expect(await screen.findByText(/^You're offline\./)).toBeOnTheScreen();
    expect(screen.queryByText(/fetch failed/)).not.toBeOnTheScreen();
    expect(screen.getByRole("button", { name: "Try again" })).toBeEnabled();
  });
});
