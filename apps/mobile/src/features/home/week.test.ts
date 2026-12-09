import { buildWeek, startOfWeek } from "./week";

// Wednesday 9 December 2026, 10:00 local time.
const NOW = new Date(2026, 11, 9, 10, 0);
const at = (day: number, hour = 6) => new Date(2026, 11, day, hour, 30).toISOString();

describe("startOfWeek", () => {
  it("starts on Monday", () => {
    expect(startOfWeek(NOW)).toEqual(new Date(2026, 11, 7));
    // A Sunday belongs to the week that started six days earlier.
    expect(startOfWeek(new Date(2026, 11, 13, 22))).toEqual(new Date(2026, 11, 7));
  });
});

describe("buildWeek", () => {
  it("lays out Monday to Sunday and marks today", () => {
    const { days } = buildWeek(NOW, [], []);
    expect(days.map((d) => d.date)).toEqual([7, 8, 9, 10, 11, 12, 13]);
    expect(days.filter((d) => d.today).map((d) => d.date)).toEqual([9]);
  });

  it("counts attended and missed classes this week, skipping excused and other weeks", () => {
    const week = buildWeek(
      NOW,
      [
        { startsAt: at(7), status: "present" },
        { startsAt: at(8), status: "absent" },
        { startsAt: at(9), status: "partial" },
        { startsAt: at(9, 18), status: "excused" },
        { startsAt: at(4), status: "present" },
      ],
      [],
    );
    expect(week.attended).toBe(2);
    expect(week.counted).toBe(3);
    expect(week.days.map((d) => d.mark)).toEqual([
      "attended",
      "missed",
      "attended",
      "none",
      "none",
      "none",
      "none",
    ]);
  });

  it("marks days with a coming class, without overriding a recorded one", () => {
    const week = buildWeek(
      NOW,
      [{ startsAt: at(9), status: "present" }],
      [{ startsAt: at(9, 18) }, { startsAt: at(11) }, { startsAt: at(15) }],
    );
    expect(week.days.find((d) => d.date === 9)?.mark).toBe("attended");
    expect(week.days.find((d) => d.date === 11)?.mark).toBe("class");
    expect(week.attended).toBe(1);
  });
});
