import { addDays, monthGrid, parseIsoDate, toIsoDate } from "./calendar";

describe("calendar dates", () => {
  it("formats and parses local calendar dates without a time-zone shift", () => {
    expect(toIsoDate(new Date(2026, 11, 9))).toBe("2026-12-09");
    expect(parseIsoDate("2026-12-09")).toEqual({ year: 2026, month: 11, day: 9 });
  });

  it("moves across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
  });

  it("lays a month out in Monday-first weeks with blanks around it", () => {
    // December 2026 starts on a Tuesday and has 31 days.
    const weeks = monthGrid(2026, 11);
    expect(weeks[0]).toEqual([
      null,
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(weeks.at(-1)).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      null,
      null,
      null,
    ]);
    expect(weeks.every((w) => w.length === 7)).toBe(true);
  });
});
