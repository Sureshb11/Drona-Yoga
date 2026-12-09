/**
 * Billing rules as pure functions (no database, no clock), so each one is tested directly.
 * Amounts are integer paise. Periods are UTC instants.
 */

export interface BillingRules {
  /** Days of continued access after a plan ends (BUSINESS-RULES.md §2; default 0). */
  graceDays: number;
  /** Smallest charge for a pro-rated add-on (D-06), in paise. */
  addonMinimumPaise: number;
  /** An add-on's monthly price covers this many days when pro-rated. */
  daysPerMonth: number;
  /** A pending checkout older than this is closed as abandoned. */
  abandonAfterHours: number;
  /** The reconciliation job re-checks unsettled orders up to this age. */
  reconcileWindowDays: number;
}

/** Defaults until admin-editable settings arrive (roadmap Phase 7). */
export const DEFAULT_BILLING_RULES: BillingRules = {
  graceDays: 0,
  addonMinimumPaise: 9_900,
  daysPerMonth: 30,
  abandonAfterHours: 24,
  reconcileWindowDays: 3,
};

export const DAY_MS = 86_400_000;

/**
 * Adds calendar months in UTC, keeping the time of day. A day that doesn't exist in the target
 * month is clamped to its last day (31 Jan + 1 month = 28/29 Feb), so a term never skips a month.
 */
export function addMonths(date: Date, months: number): Date {
  const y = date.getUTCFullYear();
  const m = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(
    Date.UTC(
      y,
      m,
      Math.min(date.getUTCDate(), lastDay),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
      date.getUTCMilliseconds(),
    ),
  );
}

export function plusDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

/** Whole days from `from` to `to`, counting a started day as a day (0 when `to` is not later). */
export function daysBetween(from: Date, to: Date): number {
  return Math.max(0, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
}

/** Rounds up to a whole rupee (D-06). */
export function roundUpToRupee(paise: number): number {
  return Math.ceil(paise / 100) * 100;
}

/**
 * An add-on bought on top of a running plan: its monthly price for the days left on that plan,
 * rounded up to a whole rupee, never below the minimum charge (D-06).
 */
export function proratedAddonPrice(
  monthlyPricePaise: number,
  days: number,
  rules: Pick<BillingRules, "addonMinimumPaise" | "daysPerMonth">,
): number {
  const exact = Math.ceil((monthlyPricePaise * days) / rules.daysPerMonth);
  return Math.max(rules.addonMinimumPaise, roundUpToRupee(exact));
}

/** An add-on bought together with a plan covers the whole term: monthly price × months. */
export function addonPriceForTerm(monthlyPricePaise: number, months: number): number {
  return monthlyPricePaise * months;
}

/** When a plan bought now starts: now, or when the last paid plan ends (renewals stack). */
export function nextPlanStart(now: Date, paidPlanEnds: readonly Date[]): Date {
  const latest = paidPlanEnds.reduce((max, end) => (end > max ? end : max), now);
  return new Date(latest.getTime());
}

/** End of the grace period for a plan ending at `endsAt`, or null when there is none. */
export function graceUntil(endsAt: Date, graceDays: number): Date | null {
  return graceDays > 0 ? plusDays(endsAt, graceDays) : null;
}

export function formatMonths(months: number): string {
  return months === 1 ? "1 month" : `${months} months`;
}

/** Receipt numbers: RCPT-<year>-<sequence, at least 5 digits>. */
export function formatReceiptNumber(year: number, sequence: number): string {
  return `RCPT-${year}-${String(sequence).padStart(5, "0")}`;
}

/** "₹1,499" for messages and receipts (INR only in v1, D-19). */
export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(rupees) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
