import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Card } from "@/components/ui/card";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

/** What a plan card shows: a live catalogue plan or add-on (or a fixture plan on marketing pages). */
export interface PlanCardPlan {
  name: string;
  description: string;
  pricePaise: number;
  currency: string;
  durationMonths: number;
  features: readonly string[];
  highlighted: boolean;
  /** Add-ons are priced per month; base plans for their whole term. */
  kind?: "base" | "addon";
}

interface PlanCardProps {
  plan: PlanCardPlan;
  action?: ReactNode;
  badge?: string;
  current?: boolean;
  className?: string;
}

export function planPeriodLabel(plan: PlanCardPlan): string {
  if (plan.kind === "addon") return "per month";
  return plan.durationMonths === 1 ? "per month" : `for ${plan.durationMonths} months`;
}

export function PlanCard({ plan, action, badge, current, className }: PlanCardProps) {
  const perMonth = Math.round(plan.pricePaise / plan.durationMonths / 100) * 100;
  const highlighted = plan.highlighted && !current;
  return (
    <Card
      className={cn(
        "relative gap-5 p-6",
        highlighted && "border-primary shadow-lg ring-1 ring-primary/30",
        current && "border-success ring-1 ring-success/30",
        className,
      )}
    >
      {(badge || highlighted || current) && (
        <span
          className={cn(
            "absolute -top-3 left-6 rounded-full px-3 py-1 text-xs font-semibold",
            current ? "bg-success text-success-foreground" : "bg-primary text-primary-foreground",
          )}
        >
          {current ? "Your plan" : (badge ?? "Most popular")}
        </span>
      )}
      <div className="flex flex-col gap-1">
        <h3 className="font-heading text-xl font-medium">{plan.name}</h3>
        <p className="text-sm text-muted-foreground">{plan.description}</p>
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex items-baseline gap-1.5">
          <span className="text-4xl font-semibold tracking-tight">
            {formatMoney(plan.pricePaise, plan.currency)}
          </span>
          <span className="text-sm text-muted-foreground">{planPeriodLabel(plan)}</span>
        </p>
        {plan.kind !== "addon" && plan.durationMonths > 1 && (
          <p className="text-sm text-muted-foreground">
            {formatMoney(perMonth, plan.currency)} per month, billed once
          </p>
        )}
      </div>
      <ul className="flex flex-col gap-2.5 text-sm">
        {plan.features.map((feature) => (
          <li key={feature} className="flex gap-2.5">
            <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary-strong" />
            {feature}
          </li>
        ))}
      </ul>
      {action && <div className="mt-auto pt-2">{action}</div>}
    </Card>
  );
}
