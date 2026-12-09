import { cn } from "@/lib/utils";

/**
 * Abstract decorative motif (rising sun over layered horizon lines) drawn in brand tokens.
 * Purely decorative: hidden from assistive technology.
 */
export function SunriseOrnament({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 400 400"
      aria-hidden="true"
      focusable="false"
      className={cn("pointer-events-none select-none", className)}
    >
      <circle cx="200" cy="210" r="150" className="fill-secondary/25" />
      <circle cx="200" cy="210" r="104" className="fill-secondary/40" />
      <circle cx="200" cy="210" r="60" className="fill-secondary/70" />
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M20 ${250 + i * 26} C 120 ${226 + i * 26}, 280 ${274 + i * 26}, 380 ${250 + i * 26}`}
          className="fill-none stroke-primary/30"
          strokeWidth={i === 0 ? 2 : 1.25}
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}

/** Soft flowing line used as a section divider. */
export function WaveDivider({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 1200 40"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
      className={cn("h-6 w-full", className)}
    >
      <path
        d="M0 20 C 200 0, 400 40, 600 20 S 1000 0, 1200 20"
        className="fill-none stroke-primary/25"
        strokeWidth="1.5"
      />
    </svg>
  );
}
