import { formatStartsIn, initials, parseRupees, rupeesInput } from "./format";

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

describe("parseRupees", () => {
  it("turns typed rupees into integer paise", () => {
    expect(parseRupees("3999")).toBe(399900);
    expect(parseRupees("₹ 3,999.5")).toBe(399950);
    expect(parseRupees("0.05")).toBe(5);
  });

  it("refuses anything that isn't a plain non-negative amount", () => {
    for (const bad of ["", "-1", "12.345", "abc", "1.2.3"]) expect(parseRupees(bad)).toBeNull();
  });

  it("round-trips through the input format", () => {
    expect(rupeesInput(399900)).toBe("3999");
    expect(rupeesInput(399950)).toBe("3999.50");
    expect(parseRupees(rupeesInput(123456))).toBe(123456);
  });
});
