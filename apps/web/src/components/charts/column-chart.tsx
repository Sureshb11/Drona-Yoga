"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import { formatValue, niceTicks, type ValueFormat } from "./format-value";

interface ColumnChartProps {
  data: Array<{ label: string; value: number }>;
  format: ValueFormat;
  /** Accessible name; the visible title lives in the surrounding card. */
  label: string;
  className?: string;
}

const HEIGHT = 220;
const PAD = { top: 16, right: 8, bottom: 28, left: 48 };

/**
 * Single-series column chart: brand-primary columns (≤24px, 4px rounded data-end), hairline
 * gridlines, hover/focus tooltip and a table view. No legend: the card title names the series.
 */
export function ColumnChart({ data, format, label, className }: ColumnChartProps) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const ticks = niceTicks(Math.max(...data.map((d) => d.value), 1));
  const max = ticks.at(-1) ?? 1;
  const width = 560;
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const band = plotW / data.length;
  const barW = Math.min(24, band * 0.5);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;
  const activeDatum = active === null ? null : data[active];

  return (
    <figure className={cn("flex flex-col gap-3", className)}>
      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${label}. ${data.map((d) => `${d.label}: ${formatValue(d.value, format)}`).join(", ")}`}
          className="h-auto w-full overflow-visible"
          onMouseLeave={() => setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(t)}
                y2={y(t)}
                className="stroke-border"
                strokeWidth={1}
              />
              <text
                x={PAD.left - 8}
                y={y(t)}
                dy="0.32em"
                textAnchor="end"
                className="fill-muted-foreground text-[11px] tabular-nums"
              >
                {formatValue(t, format, true)}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = PAD.left + band * i + band / 2;
            const top = y(d.value);
            const h = Math.max(PAD.top + plotH - top, d.value > 0 ? 2 : 0);
            const r = Math.min(4, h);
            const x = cx - barW / 2;
            const bottom = PAD.top + plotH;
            return (
              <g
                key={d.label}
                tabIndex={0}
                role="button"
                aria-label={`${d.label}: ${formatValue(d.value, format)}`}
                onMouseEnter={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive(null)}
                className="cursor-default outline-none"
              >
                {/* Hit target wider than the mark. */}
                <rect
                  x={PAD.left + band * i}
                  y={PAD.top}
                  width={band}
                  height={plotH}
                  className="fill-transparent"
                />
                {h > 0 && (
                  <path
                    d={`M${x},${bottom} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${bottom} Z`}
                    className={cn(
                      "fill-primary-strong transition-opacity",
                      active !== null && active !== i && "opacity-40",
                    )}
                  />
                )}
                <text
                  x={cx}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[11px]"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
        {activeDatum && active !== null && (
          <div
            role="status"
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-full rounded-lg border bg-popover px-3 py-2 text-sm shadow-md"
            style={{
              left: `${((PAD.left + band * active + band / 2) / width) * 100}%`,
              top: `${(y(activeDatum.value) / HEIGHT) * 100}%`,
            }}
          >
            <p className="text-xs text-muted-foreground">{activeDatum.label}</p>
            <p className="font-semibold">{formatValue(activeDatum.value, format)}</p>
          </div>
        )}
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded-sm text-muted-foreground hover:text-foreground">
          View as table
        </summary>
        <table id={tableId} className="mt-2 w-full text-left">
          <caption className="sr-only">{label}</caption>
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-1.5 font-medium">
                Period
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="border-b last:border-0">
                <td className="py-1.5">{d.label}</td>
                <td className="py-1.5 text-right tabular-nums">{formatValue(d.value, format)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
