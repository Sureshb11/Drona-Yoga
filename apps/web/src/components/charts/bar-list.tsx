import { cn } from "@/lib/utils";
import { formatValue, type ValueFormat } from "./format-value";

interface BarListProps {
  data: Array<{ label: string; value: number; hint?: string }>;
  format: ValueFormat;
  label: string;
  /** Fixed scale maximum (e.g. 100 for percentages); defaults to the largest value. */
  max?: number;
  className?: string;
}

/** Ranked horizontal bars (single series): label and value as text, the bar carries magnitude. */
export function BarList({ data, format, label, max, className }: BarListProps) {
  const scale = max ?? Math.max(...data.map((d) => d.value), 1);
  return (
    <ul aria-label={label} className={cn("flex flex-col gap-4", className)}>
      {data.map((d) => (
        <li key={d.label} className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate">
              {d.label}
              {d.hint && <span className="ml-2 text-xs text-muted-foreground">{d.hint}</span>}
            </span>
            <span className="font-medium tabular-nums">{formatValue(d.value, format)}</span>
          </div>
          <div className="h-2 rounded-full bg-muted" aria-hidden="true">
            <div
              className="h-2 rounded-full bg-primary"
              style={{ width: `${Math.max((d.value / scale) * 100, d.value > 0 ? 2 : 0)}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
