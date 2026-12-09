/**
 * Display formatting for the web app. Locale is Indian English and amounts are INR by default.
 * Times are always formatted in an explicit IANA time zone (the batch's, or the platform default)
 * so server and browser render identical strings.
 */
export const DEFAULT_TIME_ZONE = "Asia/Kolkata";
const LOCALE = "en-IN";

export function formatMoney(minorUnits: number, currency = "INR"): string {
  const major = minorUnits / 100;
  return new Intl.NumberFormat(LOCALE, {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

export function formatCompactNumber(value: number): string {
  return new Intl.NumberFormat(LOCALE, { notation: "compact", maximumFractionDigits: 1 }).format(
    value,
  );
}

export function formatDate(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(new Date(iso));
}

export function formatShortDate(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "short", timeZone }).format(
    new Date(iso),
  );
}

export function formatTime(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat(LOCALE, { hour: "numeric", minute: "2-digit", timeZone })
    .format(new Date(iso))
    .replace(/\s?(am|pm)$/i, (m) => ` ${m.trim().toLowerCase()}`);
}

export function formatTimeRange(startIso: string, endIso: string, timeZone = DEFAULT_TIME_ZONE) {
  return `${formatTime(startIso, timeZone)} – ${formatTime(endIso, timeZone)}`;
}

export function formatDateTime(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return `${formatDate(iso, timeZone)}, ${formatTime(iso, timeZone)}`;
}

/** Calendar-day key (YYYY-MM-DD) in a time zone, for grouping. */
export function dayKey(iso: string, timeZone = DEFAULT_TIME_ZONE): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date(iso));
}

/** "Today", "Tomorrow", "Yesterday" or a short date, relative to `now`. */
export function formatRelativeDay(iso: string, now: Date, timeZone = DEFAULT_TIME_ZONE): string {
  const target = dayKey(iso, timeZone);
  const day = (offset: number) =>
    dayKey(new Date(now.getTime() + offset * 86_400_000).toISOString(), timeZone);
  if (target === day(0)) return "Today";
  if (target === day(1)) return "Tomorrow";
  if (target === day(-1)) return "Yesterday";
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(new Date(iso));
}

/** "in 2 h", "in 3 days", "5 min ago". */
export function formatRelativeTime(iso: string, now: Date): string {
  const diffMinutes = Math.round((new Date(iso).getTime() - now.getTime()) / 60_000);
  const rtf = new Intl.RelativeTimeFormat(LOCALE, { numeric: "auto", style: "short" });
  const abs = Math.abs(diffMinutes);
  if (abs < 60) return rtf.format(diffMinutes, "minute");
  if (abs < 60 * 24) return rtf.format(Math.round(diffMinutes / 60), "hour");
  return rtf.format(Math.round(diffMinutes / (60 * 24)), "day");
}

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export function formatWeekdays(weekdays: readonly number[]): string {
  const sorted = [...weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (sorted.length === 7) return "Daily";
  if (sorted.join() === "1,2,3,4,5") return "Mon – Fri";
  if (sorted.join() === "1,2,3,4,5,6") return "Mon – Sat";
  return sorted.map((d) => WEEKDAY_NAMES[d]).join(", ");
}

/** "06:30" → "6:30 am". */
export function formatClockTime(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "pm" : "am";
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m).padStart(2, "0")} ${suffix}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function formatBytes(bytes: number): string {
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function formatPercent(value: number): string {
  return `${Math.round(value)}%`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (
    (parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "")
  ).toUpperCase();
}

export function pluralize(count: number, singular: string, plural = `${singular}s`): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/** Turns snake_case / enum values into sentence case labels. */
export function humanize(value: string): string {
  const text = value.replace(/[_.]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
