import { describe, expect, it } from "vitest";
import { addDays, localDate, weekdayOf, zonedTimeToUtc, zoneOffsetMinutes } from "./time";

describe("time-zone helpers", () => {
  it("converts local wall-clock time to UTC", () => {
    expect(zonedTimeToUtc("2026-12-08", "06:30", "Asia/Kolkata").toISOString()).toBe(
      "2026-12-08T01:00:00.000Z",
    );
    expect(zonedTimeToUtc("2026-12-08", "06:30", "UTC").toISOString()).toBe(
      "2026-12-08T06:30:00.000Z",
    );
  });

  it("handles daylight saving time", () => {
    // New York: EST (−5) in January, EDT (−4) in July.
    expect(zonedTimeToUtc("2027-01-15", "18:00", "America/New_York").toISOString()).toBe(
      "2027-01-15T23:00:00.000Z",
    );
    expect(zonedTimeToUtc("2027-07-15", "18:00", "America/New_York").toISOString()).toBe(
      "2027-07-15T22:00:00.000Z",
    );
    expect(zoneOffsetMinutes(new Date("2027-07-15T12:00:00Z"), "America/New_York")).toBe(-240);
  });

  it("finds the local date and weekday", () => {
    expect(localDate(new Date("2026-12-07T20:00:00Z"), "Asia/Kolkata")).toBe("2026-12-08");
    expect(weekdayOf("2026-12-08")).toBe(2); // Tuesday
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});
