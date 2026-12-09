import type { LucideIcon } from "lucide-react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: string;
  value: string;
  hint?: string;
  icon?: LucideIcon;
  /** Signed change vs a named period; colour reflects whether the direction is good. */
  delta?: { value: string; direction: "up" | "down"; good: boolean; period: string };
  className?: string;
}

/** Stat tile: sentence-case label, sans semibold value, optional delta. */
export function StatCard({ label, value, hint, icon: Icon, delta, className }: StatCardProps) {
  const DeltaIcon = delta?.direction === "up" ? TrendingUp : TrendingDown;
  return (
    <Card className={cn("gap-3 p-5", className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && (
          <span className="grid size-8 place-items-center rounded-full bg-accent text-accent-foreground">
            <Icon aria-hidden="true" className="size-4" />
          </span>
        )}
      </div>
      <p className="text-3xl font-semibold tracking-tight">{value}</p>
      {(delta || hint) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
          {delta && (
            <span
              className={cn(
                "inline-flex items-center gap-1 font-medium",
                delta.good ? "text-success" : "text-destructive",
              )}
            >
              <DeltaIcon aria-hidden="true" className="size-4" />
              {delta.value}
              <span className="sr-only">{delta.good ? "(improvement)" : "(decline)"}</span>
            </span>
          )}
          {delta && <span className="text-muted-foreground">vs {delta.period}</span>}
          {hint && !delta && <span className="text-muted-foreground">{hint}</span>}
        </div>
      )}
    </Card>
  );
}
