"use client";

import { Loader2, Sparkles } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate, formatMoney, pluralize } from "@/lib/format";
import { TAX_NOTE, useMembershipData } from "./membership-overview";
import { useRazorpayCheckout } from "./use-razorpay-checkout";

/**
 * /student/plans/add-ons: add-ons for the plan running now, priced by the server for the days
 * left on it (they end with the plan). Add-ons already held, or included, are not offered.
 */
export function AddonShop() {
  const { data, error } = useMembershipData();
  const { pay, busy, message } = useRazorpayCheckout();
  const [buying, setBuying] = useState<string | null>(null);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Skeleton className="h-64 w-full" />;
  const { membership } = data;

  if (membership.state !== "active" || !membership.current) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Add-ons need an active membership"
        description={
          membership.state === "grace"
            ? "Your plan has ended. Renew it first, then add extras for the new period."
            : "Choose a membership plan first. You can add extras with it at checkout."
        }
        action={
          <Button asChild>
            <Link href="/student/plans">View plans</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {membership.addons.length > 0 && (
        <SectionCard title="Your add-ons">
          <ul className="flex flex-col gap-2 text-sm">
            {membership.addons.map((a) => (
              <li key={a.id} className="flex justify-between gap-4">
                <span className="font-medium">{a.name}</span>
                <span className="text-muted-foreground">until {formatDate(a.endsAt)}</span>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
      <section aria-labelledby="addons-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="addons-heading" className="text-xl font-semibold">
            Available for your {membership.current.name} plan
          </h2>
          <p className="text-sm text-muted-foreground">
            Priced for the{" "}
            {pluralize(membership.eligibleAddons[0]?.days ?? membership.daysLeft ?? 0, "day")} left
            on your plan; each ends with it on {formatDate(membership.current.endsAt)}. {TAX_NOTE}
          </p>
        </div>
        {membership.eligibleAddons.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You already have every add-on available for this plan.
          </p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
            {membership.eligibleAddons.map(({ addon, pricePaise, days }) => (
              <Card key={addon.id} className="gap-4 p-6">
                <div className="flex flex-col gap-1">
                  <h3 className="font-heading text-lg font-medium">{addon.name}</h3>
                  <p className="text-sm text-muted-foreground">{addon.description}</p>
                </div>
                <p className="flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold tracking-tight">
                    {formatMoney(pricePaise, addon.currency)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    for {pluralize(days, "day")}
                  </span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {formatMoney(addon.monthlyPricePaise, addon.currency)} per month, pro-rated.
                </p>
                <Button
                  className="mt-auto"
                  disabled={busy}
                  onClick={() => {
                    setBuying(addon.id);
                    void pay({ addonIds: [addon.id] }).finally(() => setBuying(null));
                  }}
                >
                  {busy && buying === addon.id && (
                    <Loader2 aria-hidden="true" className="animate-spin" />
                  )}
                  Add {addon.name}
                </Button>
              </Card>
            ))}
          </div>
        )}
        {message && (
          <p role="status" className="text-sm text-muted-foreground">
            {message}
          </p>
        )}
      </section>
    </div>
  );
}
