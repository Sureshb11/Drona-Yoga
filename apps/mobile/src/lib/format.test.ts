import { formatStartsIn, initials } from "./format";

describe("formatStartsIn", () => {
  const now = new Date(2026, 11, 9, 14, 0); // 9 Dec, 2 pm local time
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  it("says a class that has begun is starting now", () => {
    expect(formatStartsIn(at(9, 13, 55), now)).toBe("Starting now");
    expect(formatStartsIn(at(9, 14), now)).toBe("Starting now");
  });

  it("counts minutes, then hours and minutes, on the same day", () => {
    expect(formatStartsIn(at(9, 14, 12), now)).toBe("in 12 min");
    expect(formatStartsIn(at(9, 16, 15), now)).toBe("in 2 h 15 min");
    expect(formatStartsIn(at(9, 17), now)).toBe("in 3 h");
  });

  it("names tomorrow and counts days after that", () => {
    expect(formatStartsIn(at(10, 6, 30), now)).toBe("Tomorrow");
    expect(formatStartsIn(at(10, 18), now)).toBe("Tomorrow");
    expect(formatStartsIn(at(12, 6, 30), now)).toBe("in 3 days");
  });

  it("counts hours overnight when the class is under 12 hours away", () => {
    expect(formatStartsIn(at(10, 6, 30), new Date(2026, 11, 9, 22, 0))).toBe("in 8 h 30 min");
  });

  it("keeps a late-evening class today in hours", () => {
    expect(formatStartsIn(at(9, 23, 30), new Date(2026, 11, 9, 7, 0))).toBe("in 16 h");
  });
});

describe("initials", () => {
  it("takes the first and last initials", () => {
    expect(initials("Ananya Rao")).toBe("AR");
    expect(initials("  meera  ")).toBe("M");
    expect(initials("Sri Ram Kumar")).toBe("SK");
    expect(initials("")).toBe("?");
  });
});
