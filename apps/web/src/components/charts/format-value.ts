import { formatCompactNumber, formatMoney } from "@/lib/format";

export type ValueFormat = "money" | "number" | "percent";

export function formatValue(value: number, format: ValueFormat, compact = false): string {
  if (format === "money") {
    if (compact && value >= 100_000) return `₹${formatCompactNumber(value / 100)}`;
    return formatMoney(value);
  }
  if (format === "percent") return `${Math.round(value)}%`;
  return compact ? formatCompactNumber(value) : value.toLocaleString("en-IN");
}

/** Rounds an axis maximum up to a clean step (1, 2, 2.5 or 5 × 10^n) with `count` ticks. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const rough = max / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough) ?? rough;
  return Array.from({ length: count + 1 }, (_, i) => i * step);
}
