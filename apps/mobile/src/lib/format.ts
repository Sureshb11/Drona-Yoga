/** Dates render in the viewer's own time zone (the device's), per the platform conventions. */

export function formatTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(
    new Date(iso),
  );
}

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

const dayStart = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** "Today", "Yesterday" or a short date, for chat day separators. */
export function formatDay(iso: string, now = new Date()): string {
  const days = Math.round(
    (dayStart(now).getTime() - dayStart(new Date(iso)).getTime()) / 86_400_000,
  );
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(new Date(iso));
}

export const sameDay = (a: string, b: string) =>
  dayStart(new Date(a)).getTime() === dayStart(new Date(b)).getTime();

/** "now", "5m", "3h", "2d" or a date, for list rows. */
export function formatShortAgo(iso: string, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / (24 * 60))}d`;
  return new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" }).format(
    new Date(iso),
  );
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Weekdays 0 = Sunday … 6 = Saturday, listed Monday first. */
export function formatWeekdays(weekdays: readonly number[]): string {
  const sorted = [...weekdays].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  if (sorted.length === 7) return "Daily";
  return sorted.map((d) => WEEKDAYS[d]).join(", ");
}

/** "06:30" → "6:30 am". */
export function formatClock(hhmm: string): string {
  const [h = 0, m = 0] = hhmm.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h >= 12 ? "pm" : "am"}`;
}

/** Integer minor units (paise) → "₹1,499" or "₹1,499.50". */
export function formatMoney(minorUnits: number, currency = "INR"): string {
  const major = minorUnits / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: Number.isInteger(major) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
}

/** "8 Dec 2026", in the device's time zone. */
export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

/** "6:30 – 7:30 am" style range for a class, in the device's time zone. */
export function formatTimeRange(startIso: string, endIso: string): string {
  const fmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
  return `${fmt.format(new Date(startIso))} – ${fmt.format(new Date(endIso))}`;
}

/** 0.873 → "87%". */
export function formatPercent(ratio: number): string {
  return `${Math.round(ratio * 100)}%`;
}

/** 3725 seconds → "1 h 2 min"; under a minute → "under a minute". */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "under a minute";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h} h${m ? ` ${m} min` : ""}` : `${m} min`;
}

/**
 * How long until a class starts, for the next-class card: "Starting now", "in 12 min",
 * "in 2 h 15 min", "Tomorrow" or "in 3 days".
 */
export function formatStartsIn(startIso: string, now = new Date()): string {
  const minutes = Math.ceil((new Date(startIso).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return "Starting now";
  if (minutes < 60) return `in ${minutes} min`;
  if (minutes < 12 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return `in ${h} h${m ? ` ${m} min` : ""}`;
  }
  const days = Math.round(
    (dayStart(new Date(startIso)).getTime() - dayStart(now).getTime()) / 86_400_000,
  );
  if (days <= 0) return `in ${Math.floor(minutes / 60)} h`;
  if (days === 1) return "Tomorrow";
  return `in ${days} days`;
}

/** Up to two initials for an avatar: "Ananya Rao" → "AR", "meera" → "M". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "";
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? "") : "";
  return (first + last).toUpperCase() || "?";
}

/**
 * What an admin typed as rupees ("3999", "3,999.5", "₹ 1,499.00") → integer paise, or null when it
 * isn't a valid non-negative amount with at most two decimals. The server validates again.
 */
export function parseRupees(text: string): number | null {
  const cleaned = text.replace(/[₹,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole = "0", fraction = ""] = cleaned.split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(paise) ? paise : null;
}

/** Integer paise → what to show in a rupee input: "3999" or "3999.50". */
export function rupeesInput(paise: number): string {
  return paise % 100 === 0 ? String(paise / 100) : (paise / 100).toFixed(2);
}
