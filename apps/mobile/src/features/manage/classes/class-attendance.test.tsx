import { screen, userEvent } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { renderInApp } from "@/testing/render-in-app";
import { ClassAttendance } from "./class-attendance";

jest.mock("@/lib/api", () => ({
  api: { classes: { attendance: jest.fn(), correctAttendance: jest.fn() } },
}));

const CLASS = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STUDENT = "66666666-6666-4666-8666-666666666666";
const entry = {
  student: { id: STUDENT, name: "Meera", avatarUrl: null },
  status: "absent" as const,
  connectedSeconds: 120,
  joinedAt: null,
  leftAt: null,
  inRoom: false,
  corrected: false,
  correctionReason: null,
};

describe("ClassAttendance", () => {
  it("corrects a record only with a reason and shows the new status", async () => {
    const user = userEvent.setup();
    jest.mocked(api.classes.attendance).mockResolvedValue({
      classId: CLASS,
      status: "ended",
      final: true,
      thresholdPercent: 75,
      scheduledSeconds: 3600,
      entries: [entry],
    } as never);
    jest.mocked(api.classes.correctAttendance).mockResolvedValue({
      ...entry,
      status: "present",
      corrected: true,
      correctionReason: "Camera failed, was in class",
    } as never);
    await renderInApp(<ClassAttendance classId={CLASS} />);
    await user.press(await screen.findByTestId(`attendance-${STUDENT}`));
    await user.press(screen.getByText("Mark present"));
    await user.type(screen.getByTestId("attendance-reason-reason"), "Camera failed, was in class");
    await user.press(screen.getByTestId("attendance-reason-confirm"));
    expect(api.classes.correctAttendance).toHaveBeenCalledWith(CLASS, STUDENT, {
      status: "present",
      reason: "Camera failed, was in class",
    });
    expect(await screen.findByText(/Present · /)).toBeOnTheScreen();
  });

  it("waits for the class to end before allowing corrections", async () => {
    jest.mocked(api.classes.attendance).mockResolvedValue({
      classId: CLASS,
      status: "live",
      final: false,
      thresholdPercent: 75,
      scheduledSeconds: 3600,
      entries: [{ ...entry, status: null, inRoom: true }],
    } as never);
    await renderInApp(<ClassAttendance classId={CLASS} />);
    expect(
      await screen.findByText("Attendance is recorded when the class ends."),
    ).toBeOnTheScreen();
  });
});
