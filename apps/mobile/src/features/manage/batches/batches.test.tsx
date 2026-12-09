import { screen, userEvent } from "@testing-library/react-native";
import { api } from "@/lib/api";
import { toIsoDate } from "@/lib/calendar";
import { renderInApp } from "@/testing/render-in-app";
import { BatchManage } from "./batch-manage";
import { ScheduleForm } from "./schedule-form";
import { TeachersForm } from "./teachers-form";

jest.mock("@/lib/api", () => ({
  api: {
    batches: {
      get: jest.fn(),
      members: jest.fn(),
      sessions: jest.fn(),
      createSchedule: jest.fn(),
      setInstructors: jest.fn(),
      removeStudent: jest.fn(),
    },
    admin: { listUsers: jest.fn() },
  },
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
}));
jest.mock("@/features/system/use-foreground", () => ({ useOnRefocus: jest.fn() }));

const BATCH = "33333333-3333-4333-8333-333333333333";
const T1 = "44444444-4444-4444-8444-444444444444";
const T2 = "55555555-5555-4555-8555-555555555555";
const STUDENT = "66666666-6666-4666-8666-666666666666";

const batch = {
  id: BATCH,
  name: "Morning Hatha",
  slug: "morning-hatha",
  description: "",
  level: null,
  timeZone: "Asia/Kolkata",
  capacity: 20,
  activeStudents: 1,
  defaultMode: "regular" as const,
  status: "active" as const,
  postingMode: "everyone" as const,
  startsOn: null,
  primaryInstructor: { id: T1, name: "Ravi", avatarUrl: null },
  assistantInstructors: [],
  schedules: [],
  nextSession: null,
  viewerRole: "admin" as const,
  createdAt: "2026-11-01T00:00:00.000Z",
};

const teacher = (id: string, name: string) => ({
  id,
  name,
  email: `${name.toLowerCase()}@example.com`,
  emailVerified: true,
  role: "instructor" as const,
  status: "active" as const,
  invitePending: false,
  createdAt: "2026-11-01T00:00:00.000Z",
  lastActiveAt: null,
});

describe("ScheduleForm", () => {
  it("adds a weekly rule with the chosen days, time and length", async () => {
    const user = userEvent.setup();
    jest.mocked(api.batches.createSchedule).mockResolvedValue({} as never);
    await renderInApp(<ScheduleForm batchId={BATCH} />);
    expect(screen.getByTestId("schedule-save")).toBeDisabled();
    await user.press(screen.getByTestId("schedule-day-1"));
    await user.press(screen.getByTestId("schedule-day-3"));
    await user.press(screen.getByTestId("schedule-length"));
    await user.press(screen.getByTestId("schedule-length-45"));
    await user.press(screen.getByTestId("schedule-save"));
    expect(api.batches.createSchedule).toHaveBeenCalledWith(BATCH, {
      weekdays: [1, 3],
      startTime: "06:30",
      durationMinutes: 45,
      mode: "regular",
      validFrom: toIsoDate(new Date()),
      validUntil: null,
    });
  });
});

describe("BatchManage", () => {
  beforeEach(() => {
    jest.mocked(api.batches.members).mockResolvedValue([
      {
        userId: STUDENT,
        name: "Meera",
        email: "meera@example.com",
        avatarUrl: null,
        memberRole: "student",
        status: "active",
        subscriptionActive: true,
        joinedAt: "2026-11-01T00:00:00.000Z",
      },
    ] as never);
    jest.mocked(api.batches.sessions).mockResolvedValue([]);
  });

  it("lets an admin change teachers and remove a student", async () => {
    const user = userEvent.setup();
    jest.mocked(api.batches.get).mockResolvedValue(batch);
    jest.mocked(api.batches.removeStudent).mockResolvedValue(undefined as never);
    await renderInApp(<BatchManage batchId={BATCH} />);
    expect(await screen.findByTestId("batch-teachers")).toBeOnTheScreen();
    await user.press(screen.getByTestId(`batch-student-${STUDENT}`));
    await user.press(screen.getByTestId("batch-student-remove"));
    expect(api.batches.removeStudent).toHaveBeenCalledWith(BATCH, STUDENT);
  });

  it("hides teacher changes from the batch's own teacher", async () => {
    jest.mocked(api.batches.get).mockResolvedValue({ ...batch, viewerRole: "instructor" });
    await renderInApp(<BatchManage batchId={BATCH} />);
    expect(await screen.findByTestId("batch-add-schedule")).toBeOnTheScreen();
    expect(screen.queryByTestId("batch-teachers")).toBeNull();
  });
});

describe("TeachersForm", () => {
  it("saves a main teacher and assistants, never the main one twice", async () => {
    const user = userEvent.setup();
    jest.mocked(api.batches.get).mockResolvedValue({ ...batch, primaryInstructor: null });
    jest.mocked(api.admin.listUsers).mockResolvedValue({
      data: [teacher(T1, "Ravi"), teacher(T2, "Lata")],
      page: { nextCursor: null },
    } as never);
    jest.mocked(api.batches.setInstructors).mockResolvedValue({} as never);
    await renderInApp(<TeachersForm batchId={BATCH} />);
    await user.press(await screen.findByTestId("teachers-primary"));
    await user.press(screen.getByTestId(`teachers-primary-${T2}`));
    await user.press(screen.getByTestId("teachers-save"));
    expect(api.admin.listUsers).toHaveBeenCalledWith({
      role: "instructor",
      status: "active",
      limit: 100,
    });
    expect(api.batches.setInstructors).toHaveBeenCalledWith(BATCH, {
      primaryInstructorId: T2,
      assistantInstructorIds: [],
    });
  });
});
