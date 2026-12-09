import type { ClassListItem } from "@repo/contracts";
import { screen } from "@testing-library/react-native";
import { renderInApp } from "@/testing/render-in-app";
import { NextClassCard } from "./dashboard";

jest.mock("@/features/auth/auth-provider", () => ({ useSession: jest.fn() }));
jest.mock("@/lib/api", () => ({ api: {} }));
jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const TEACHER = "11111111-1111-4111-8111-111111111111";
const ADMIN = "22222222-2222-4222-8222-222222222222";
const STUDENT = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-09T10:00:00.000Z");

function liveClass(role: ClassListItem["role"]): ClassListItem {
  return {
    id: "44444444-4444-4444-8444-444444444444",
    batch: { id: "55555555-5555-4555-8555-555555555555", name: "Morning Hatha", timeZone: "UTC" },
    title: "Sun salutations",
    startsAt: "2026-12-09T09:55:00.000Z",
    endsAt: "2026-12-09T10:55:00.000Z",
    mode: "regular",
    status: "live",
    instructor: { id: TEACHER, name: "Meera Iyer" },
    role,
  };
}

describe("NextClassCard", () => {
  it("tells the batch teacher it is their class", async () => {
    await renderInApp(<NextClassCard item={liveClass("host")} now={NOW} selfId={TEACHER} />);
    expect(screen.getByText("You teach this class")).toBeOnTheScreen();
    expect(screen.getByText("Open your class")).toBeOnTheScreen();
  });

  it("shows an admin who may host the real teacher instead of claiming they teach", async () => {
    await renderInApp(<NextClassCard item={liveClass("host")} now={NOW} selfId={ADMIN} />);
    expect(screen.queryByText("You teach this class")).toBeNull();
    expect(screen.getByText("Meera Iyer")).toBeOnTheScreen();
    expect(screen.getByText("You can host this class")).toBeOnTheScreen();
    expect(screen.getByText("Open class")).toBeOnTheScreen();
  });

  it("shows a student their teacher and a join button", async () => {
    await renderInApp(<NextClassCard item={liveClass("student")} now={NOW} selfId={STUDENT} />);
    expect(screen.getByText("Your teacher")).toBeOnTheScreen();
    expect(screen.getByText("Join now")).toBeOnTheScreen();
  });
});
