import { cn } from "@/lib/utils";
import { statusLabel, statusTone, type StatusTone } from "@repo/design-tokens";

const TONE_CLASS: Record<StatusTone, string> = {
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-destructive/10 text-destructive",
  info: "bg-info/10 text-info",
  neutral: "bg-muted text-muted-foreground",
  live: "bg-destructive text-destructive-foreground",
};

/** Consistent status pill for every entity status (text label + tone, never colour alone). */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = statusTone(status);
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-1.5 rounded-full bg-current",
          tone === "live" && "animate-pulse bg-destructive-foreground",
        )}
      />
      {statusLabel(status)}
    </span>
  );
}
