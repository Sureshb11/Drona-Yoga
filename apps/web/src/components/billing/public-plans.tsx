"use client";

import type { Catalog } from "@repo/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { PlanCard } from "@/components/domain/plan-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";

let cached: Promise<Catalog> | null = null;

/** Plans or add-ons for the public site, from GET /plans (the only price source). */
export function PublicPlans({
  show,
  withActions = false,
}: {
  show: "plans" | "addons";
  withActions?: boolean;
}) {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    cached ??= api.billing.catalog();
    cached.then(setCatalog).catch(() => {
      cached = null;
      setFailed(true);
    });
  }, []);

  if (failed) {
    return (
      <p className="text-sm text-muted-foreground">
        Plans couldn&apos;t be loaded right now. Please refresh the page.
      </p>
    );
  }
  if (!catalog) {
    return (
      <div className="grid gap-6 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-80 w-full" />
        ))}
      </div>
    );
  }
  if (show === "addons") {
    return (
      <div className="grid gap-6 pt-3 sm:grid-cols-2 lg:grid-cols-4">
        {catalog.addons.map((a) => (
          <PlanCard
            key={a.id}
            plan={{
              name: a.name,
              description: a.description,
              pricePaise: a.monthlyPricePaise,
              currency: a.currency,
              durationMonths: 1,
              features: [],
              highlighted: false,
              kind: "addon",
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div className="grid gap-6 pt-3 sm:grid-cols-2 lg:grid-cols-4">
      {catalog.plans.map((plan) => (
        <PlanCard
          key={plan.id}
          plan={plan}
          action={
            withActions ? (
              <Button
                asChild
                className="w-full rounded-full"
                variant={plan.highlighted ? "default" : "outline"}
              >
                <Link href={`/register?plan=${plan.code}`}>Choose {plan.name}</Link>
              </Button>
            ) : undefined
          }
        />
      ))}
    </div>
  );
}
