"use client";

import type { Catalog, CatalogAddon, CatalogPlan, Membership, Quote } from "@repo/contracts";
import { CalendarClock, Loader2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { PlanCard } from "@/components/domain/plan-card";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, formatMoney, pluralize } from "@/lib/format";
import { useRazorpayCheckout } from "./use-razorpay-checkout";

export const TAX_NOTE = "Prices include applicable taxes. You get a receipt for every payment.";

/** Load the caller's membership and the catalogue together (both server-computed). */
export function useMembershipData() {
  const [data, setData] = useState<{ membership: Membership; catalog: Catalog } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([api.billing.membership(), api.billing.catalog()])
      .then(([membership, catalog]) => setData({ membership, catalog }))
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, []);
  return { data, error };
}

/** The current membership: plan, period, days left, add-ons and stacked renewals. */
export function CurrentMembership({ membership }: { membership: Membership }) {
  const { state, current } = membership;
  if (state === "none" || !current) {
    return (
      <SectionCard title="Your membership">
        <p className="text-sm text-muted-foreground">
          You don&apos;t have a membership yet. Choose a plan below to join live classes.
        </p>
      </SectionCard>
    );
  }
  return (
    <SectionCard title="Your membership">
      <dl className="grid gap-4 sm:grid-cols-4">
        <div>
          <dt className="text-sm text-muted-foreground">Plan</dt>
          <dd className="mt-1 flex flex-wrap items-center gap-2 font-medium">
            {current.name} <StatusBadge status={state} />
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">
            {state === "expired" ? "Ended" : "Expires"}
          </dt>
          <dd className="mt-1 font-medium">{formatDate(current.endsAt)}</dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Days left</dt>
          <dd className="mt-1 font-medium tabular-nums">
            {membership.daysLeft === null ? "None" : membership.daysLeft}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Add-ons</dt>
          <dd className="mt-1 font-medium">
            {membership.addons.length ? membership.addons.map((a) => a.name).join(", ") : "None"}
          </dd>
        </div>
      </dl>
      {membership.upcoming.length > 0 && (
        <p className="mt-4 text-sm text-muted-foreground">
          Renewal paid:{" "}
          {membership.upcoming
            .map((u) => `${u.name} from ${formatDate(u.startsAt)} to ${formatDate(u.endsAt)}`)
            .join("; ")}
          .
        </p>
      )}
      {state === "grace" && current.graceUntil && (
        <p className="mt-4 flex items-center gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning">
          <CalendarClock aria-hidden="true" className="size-4" />
          Your plan has ended. You keep access until {formatDate(current.graceUntil)}; renew to
          continue.
        </p>
      )}
      {state === "active" &&
        membership.upcoming.length === 0 &&
        (membership.daysLeft ?? 99) <= 7 && (
          <p className="mt-4 flex items-center gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning">
            <CalendarClock aria-hidden="true" className="size-4" />
            Your membership ends in {pluralize(membership.daysLeft ?? 0, "day")}. Renew now; the new
            plan starts when this one ends.
          </p>
        )}
      {state === "expired" && (
        <p className="mt-4 text-sm text-muted-foreground">
          Your membership has ended. Your place in your batches is kept; choose a plan to continue.
        </p>
      )}
    </SectionCard>
  );
}

/** Add-ons that can go with a plan: not already included in it, and Premium excludes Interactive. */
function compatibleAddons(plan: CatalogPlan, addons: CatalogAddon[]) {
  const included = new Set(plan.entitlements);
  if (included.has("classroom.premium")) included.add("classroom.interactive");
  return addons.filter((a) => !included.has(a.entitlement));
}

function CheckoutPanel({
  plan,
  addons,
  onClose,
}: {
  plan: CatalogPlan;
  addons: CatalogAddon[];
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const { pay, busy, message } = useRazorpayCheckout();
  const options = useMemo(() => compatibleAddons(plan, addons), [plan, addons]);
  const request = useMemo(() => ({ planId: plan.id, addonIds: selected }), [plan.id, selected]);

  useEffect(() => {
    let live = true;
    api.billing
      .quote(request)
      .then((q) => {
        if (!live) return;
        setQuote(q);
        setQuoteError(null);
      })
      .catch((e: unknown) => {
        if (!live) return;
        setQuote(null);
        setQuoteError(toFormFailure(e).message);
      });
    return () => {
      live = false;
    };
  }, [request]);

  function toggle(addon: CatalogAddon, on: boolean) {
    setSelected((current) => {
      let next = current.filter((id) => id !== addon.id);
      if (on) {
        // Premium includes Interactive: picking one drops the other.
        const exclusive = ["classroom.premium", "classroom.interactive"];
        if (exclusive.includes(addon.entitlement)) {
          const others = new Set(
            options.filter((o) => exclusive.includes(o.entitlement)).map((o) => o.id),
          );
          next = next.filter((id) => !others.has(id));
        }
        next.push(addon.id);
      }
      return next;
    });
  }

  return (
    <Card className="gap-5 p-6" aria-labelledby="checkout-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="checkout-heading" className="font-heading text-xl font-medium">
            {plan.name} membership
          </h2>
          <p className="text-sm text-muted-foreground">
            Add extras for the same period, if you like.
          </p>
        </div>
        <Button variant="ghost" onClick={onClose} disabled={busy}>
          Change plan
        </Button>
      </div>
      {options.length > 0 && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-2 text-sm font-medium">Add-ons</legend>
          {options.map((a) => (
            <label key={a.id} className="flex items-start gap-3 rounded-lg border p-3 text-sm">
              <Checkbox
                checked={selected.includes(a.id)}
                onCheckedChange={(v) => toggle(a, v === true)}
                disabled={busy}
                className="mt-0.5"
              />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium">
                  {a.name} · {formatMoney(a.monthlyPricePaise * plan.durationMonths)}
                </span>
                <span className="text-muted-foreground">{a.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <div className="flex flex-col gap-2 rounded-lg bg-muted/50 p-4" aria-live="polite">
        {!quote && !quoteError && <Skeleton className="h-16 w-full" />}
        {quoteError && <p className="text-sm text-destructive">{quoteError}</p>}
        {quote && (
          <>
            <ul className="flex flex-col gap-1.5 text-sm">
              {quote.lines.map((l) => (
                <li key={l.refId} className="flex justify-between gap-4">
                  <span>
                    {l.name} <span className="text-muted-foreground">({l.detail})</span>
                  </span>
                  <span className="tabular-nums">{formatMoney(l.amountPaise, quote.currency)}</span>
                </li>
              ))}
            </ul>
            <p className="flex justify-between border-t pt-2 font-semibold">
              <span>Total</span>
              <span className="tabular-nums">{formatMoney(quote.totalPaise, quote.currency)}</span>
            </p>
            <p className="text-sm text-muted-foreground">
              {quote.renewal ? "Renewal: starts" : "Starts"} {formatDate(quote.lines[0]!.startsAt)}{" "}
              and runs until {formatDate(quote.lines[0]!.endsAt)}.
            </p>
          </>
        )}
      </div>
      {message && (
        <p role="status" className="text-sm text-muted-foreground">
          {message}
        </p>
      )}
      <Button
        size="lg"
        onClick={() => void pay(request)}
        disabled={busy || !quote}
        className="self-start"
      >
        {busy && <Loader2 aria-hidden="true" className="animate-spin" />}
        {quote ? `Pay ${formatMoney(quote.totalPaise, quote.currency)}` : "Pay"}
      </Button>
      <p className="text-xs text-muted-foreground">
        Secure payment by Razorpay (UPI, cards, net banking, wallets). {TAX_NOTE}
      </p>
    </Card>
  );
}

/** /student/plans: the membership, the plans and checkout. */
export function MembershipOverview() {
  const { data, error } = useMembershipData();
  const [chosen, setChosen] = useState<CatalogPlan | null>(null);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!data) return <Skeleton className="h-96 w-full" />;
  const { membership, catalog } = data;
  const renewing = membership.state === "active" || membership.state === "grace";
  const startsLater =
    new Date(membership.nextPlanStartsAt).getTime() > Date.parse(membership.serverTime) + 1000;

  return (
    <div className="flex flex-col gap-8">
      <CurrentMembership membership={membership} />
      {chosen ? (
        <CheckoutPanel plan={chosen} addons={catalog.addons} onClose={() => setChosen(null)} />
      ) : (
        <section aria-labelledby="plans-heading" className="flex flex-col gap-6">
          <div>
            <h2 id="plans-heading" className="text-xl font-semibold">
              {renewing ? "Renew or change plan" : "Plans"}
            </h2>
            <p className="text-sm text-muted-foreground">
              {startsLater
                ? `A plan bought now starts on ${formatDate(membership.nextPlanStartsAt)}, when your paid time ends. `
                : "A plan bought now starts straight away. "}
              {TAX_NOTE}
            </p>
          </div>
          {catalog.plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">No plans are on sale right now.</p>
          ) : (
            <div className="grid gap-6 pt-3 sm:grid-cols-2 xl:grid-cols-4">
              {catalog.plans.map((plan) => (
                <PlanCard
                  key={plan.id}
                  plan={plan}
                  current={membership.current?.refId === plan.id && membership.state === "active"}
                  action={
                    <Button
                      className="w-full"
                      variant={plan.highlighted ? "default" : "outline"}
                      onClick={() => setChosen(plan)}
                    >
                      {renewing ? `Renew with ${plan.name}` : `Choose ${plan.name}`}
                    </Button>
                  }
                />
              ))}
            </div>
          )}
          {membership.state === "active" && (
            <p className="text-sm">
              <Link
                href="/student/plans/add-ons"
                className="font-medium text-primary-strong hover:underline"
              >
                Add an add-on to your current plan
              </Link>
            </p>
          )}
        </section>
      )}
    </div>
  );
}
