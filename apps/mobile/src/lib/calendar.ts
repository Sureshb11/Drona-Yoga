/** Calendar dates as "YYYY-MM-DD" strings (no time zone), as the API's date fields use. */
export type IsoDate = string;

const pad = (n: number) => String(n).padStart(2, "0");

/** A local calendar date → "YYYY-MM-DD". */
export function toIsoDate(date: Date): IsoDate {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** "YYYY-MM-DD" → { year, month (0-11), day }. */
export function parseIsoDate(value: IsoDate): { year: number; month: number; day: number } {
  const [y = 1970, m = 1, d = 1] = value.split("-").map(Number);
  return { year: y, month: m - 1, day: d };
}

/** Moves a "YYYY-MM-DD" by whole days. */
export function addDays(value: IsoDate, days: number): IsoDate {
  const { year, month, day } = parseIsoDate(value);
  return toIsoDate(new Date(year, month, day + days));
}

/**
 * The weeks of a month for a calendar grid, Monday first: each cell is a "YYYY-MM-DD" or null
 * for the blanks before the 1st and after the last day.
 */
export function monthGrid(year: number, month: number): (IsoDate | null)[][] {
  const first = new Date(year, month, 1);
  const days = new Date(year, month + 1, 0).getDate();
  const lead = (first.getDay() + 6) % 7;
  const cells: (IsoDate | null)[] = [
    ...Array.from({ length: lead }, () => null),
    ...Array.from({ length: days }, (_, i) => toIsoDate(new Date(year, month, i + 1))),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: (IsoDate | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "2026-12-09" → "9 Dec 2026" (a calendar date, so no time-zone shift). */
export function formatIsoDate(value: IsoDate): string {
  const { year, month, day } = parseIsoDate(value);
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(year, month, day));
}
