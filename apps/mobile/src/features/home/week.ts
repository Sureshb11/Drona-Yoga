import type { AttendanceStatus } from "@repo/contracts";

export type DayMark = "attended" | "missed" | "class" | "none";

export interface WeekDay {
  key: string;
  /** Narrow weekday label ("M"). */
  label: string;
  /** Day of the month. */
  date: number;
  today: boolean;
  mark: DayMark;
}

export interface WeekSummary {
  days: WeekDay[];
  /** Classes attended this week (present or partial, as the server recorded them). */
  attended: number;
  /** Recorded classes this week that count (excused ones don't). */
  counted: number;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;

/** Monday 00:00 of the week containing `now`, in the phone's time zone. */
export function startOfWeek(now: Date): Date {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return start;
}

/**
 * The Home week strip: Monday to Sunday with what happened (or will) on each day. It only groups
 * records the server already decided (attendance status, scheduled classes); nothing is computed
 * about entitlement here.
 */
export function buildWeek(
  now: Date,
  attendance: readonly { startsAt: string; status: AttendanceStatus }[],
  classes: readonly { startsAt: string }[],
): WeekSummary {
  const start = startOfWeek(now);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const inWeek = (iso: string) => {
    const t = new Date(iso).getTime();
    return t >= start.getTime() && t < end.getTime();
  };

  const marks = new Map<string, DayMark>();
  const rank: Record<DayMark, number> = { none: 0, class: 1, missed: 2, attended: 3 };
  const mark = (iso: string, value: DayMark) => {
    const key = dayKey(new Date(iso));
    if (rank[value] > rank[marks.get(key) ?? "none"]) marks.set(key, value);
  };

  let attended = 0;
  let counted = 0;
  for (const entry of attendance) {
    if (!inWeek(entry.startsAt)) continue;
    if (entry.status === "present" || entry.status === "partial") {
      attended++;
      counted++;
      mark(entry.startsAt, "attended");
    } else if (entry.status === "absent") {
      counted++;
      mark(entry.startsAt, "missed");
    }
  }
  for (const c of classes) if (inWeek(c.startsAt)) mark(c.startsAt, "class");

  const label = new Intl.DateTimeFormat(undefined, { weekday: "narrow" });
  const todayKey = dayKey(now);
  const days: WeekDay[] = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    const key = dayKey(d);
    return {
      key,
      label: label.format(d),
      date: d.getDate(),
      today: key === todayKey,
      mark: marks.get(key) ?? "none",
    };
  });
  return { days, attended, counted };
}
