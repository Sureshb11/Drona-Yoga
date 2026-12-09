import type { CatalogPlan, Catalog, Membership, Quote } from "@repo/contracts";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  Screen,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDate, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { checkoutEnabled } from "./checkout-flag";
import { useCheckout } from "./use-checkout";

/** The server's price for one plan, then Pay. Prices are never computed on the phone. */
function PlanQuote({ plan, busy, onPay }: { plan: CatalogPlan; busy: boolean; onPay: () => void }) {
  const { spacing } = useAppTheme();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    api.billing.quote({ planId: plan.id, addonIds: [] }).then(
      (q) => live && setQuote(q),
      (e: unknown) => live && setError(describeError(e).description),
    );
    return () => {
      live = false;
    };
  }, [plan.id]);

  if (error) return <AppText tone="danger">{error}</AppText>;
  if (!quote) return <AppText tone="muted">Getting the price…</AppText>;
  const first = quote.lines[0];
  return (
    <View style={{ gap: spacing.sm }} testID="plan-quote">
      {quote.lines.map((l) => (
        <View key={`${l.kind}-${l.refId}`} style={{ flexDirection: "row", gap: spacing.sm }}>
          <AppText style={{ flex: 1 }}>
            {l.name} · {l.detail}
          </AppText>
          <AppText>{formatMoney(l.amountPaise, quote.currency)}</AppText>
        </View>
      ))}
      {first ? (
        <AppText variant="caption" tone="muted">
          {quote.renewal ? "Renewal: starts" : "Starts"} {formatDate(first.startsAt)} and runs until{" "}
          {formatDate(first.endsAt)}. Prices include GST.
        </AppText>
      ) : null}
      <Button
        label={`Pay ${formatMoney(quote.totalPaise, quote.currency)}`}
        size="lg"
        fullWidth
        loading={busy}
        onPress={onPay}
        testID="plan-pay"
      />
    </View>
  );
}

function PlanCard({
  plan,
  selected,
  onSelect,
  children,
}: {
  plan: CatalogPlan;
  selected: boolean;
  onSelect: () => void;
  children?: React.ReactNode;
}) {
  const { colors, spacing } = useAppTheme();
  return (
    <Card style={selected ? { borderColor: colors.primaryStrong, borderWidth: 2 } : undefined}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {plan.name}
        </AppText>
        <AppText variant="heading">{formatMoney(plan.pricePaise, plan.currency)}</AppText>
      </View>
      {plan.highlighted ? (
        <AppText variant="caption" tone="brand">
          Most popular
        </AppText>
      ) : null}
      <AppText tone="muted">{plan.description}</AppText>
      {plan.features.map((f) => (
        <AppText key={f} variant="caption">
          • {f}
        </AppText>
      ))}
      {selected ? (
        children
      ) : (
        <Button
          label={`Choose ${plan.name}`}
          variant="outline"
          size="sm"
          onPress={onSelect}
          testID={`plan-${plan.code}`}
        />
      )}
    </Card>
  );
}

/**
 * Plans and add-ons with Razorpay Checkout. Plans are priced by the server's quote; add-ons are
 * the ones the server says this student can buy now, at the server's pro-rated price.
 */
export function PlansView() {
  const { spacing } = useAppTheme();
  const { pay, busy, message } = useCheckout();
  const [planId, setPlanId] = useState<string | null>(null);
  const [buyingAddon, setBuyingAddon] = useState<string | null>(null);
  const { data, error, reload } = useApiQuery(
    useCallback(async (): Promise<{ catalog: Catalog; membership: Membership }> => {
      const [catalog, membership] = await Promise.all([
        api.billing.catalog(),
        api.billing.membership(),
      ]);
      return { catalog, membership };
    }, []),
  );

  if (!checkoutEnabled)
    return (
      <EmptyState
        title="Plans are on our website"
        description="This version of the app shows your membership but doesn't sell plans."
      />
    );
  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading plans" />;
  const { catalog, membership } = data;
  const active = membership.state === "active" || membership.state === "grace";

  return (
    <Screen>
      {message ? <Notice tone="info" title={message} testID="checkout-message" /> : null}
      {active && membership.eligibleAddons.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="heading">Add to your current plan</AppText>
          <AppText tone="muted">
            Priced for the days left on your plan; they end when it ends.
          </AppText>
          {membership.eligibleAddons.map(({ addon, pricePaise, days, endsAt }) => (
            <Card key={addon.id}>
              <View
                style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}
              >
                <AppText variant="bodyStrong" style={{ flex: 1 }}>
                  {addon.name}
                </AppText>
                <AppText variant="bodyStrong">{formatMoney(pricePaise, addon.currency)}</AppText>
              </View>
              <AppText tone="muted">{addon.description}</AppText>
              <AppText variant="caption" tone="muted">
                {days} days, until {formatDate(endsAt)}
              </AppText>
              <Button
                label={`Add ${addon.name}`}
                size="sm"
                loading={busy && buyingAddon === addon.id}
                disabled={busy}
                onPress={() => {
                  setBuyingAddon(addon.id);
                  void pay({ addonIds: [addon.id] }).finally(() => setBuyingAddon(null));
                }}
                testID={`addon-${addon.code}`}
              />
            </Card>
          ))}
        </View>
      ) : null}

      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">{active ? "Renew your membership" : "Choose a plan"}</AppText>
        {active ? (
          <AppText tone="muted">
            A renewal starts when your current plan ends ({formatDate(membership.nextPlanStartsAt)}
            ), so you never lose days.
          </AppText>
        ) : null}
        {catalog.plans.length === 0 ? (
          <EmptyState title="No plans available right now" />
        ) : (
          catalog.plans.map((plan) => (
            <PlanCard
              key={plan.id}
              plan={plan}
              selected={plan.id === planId}
              onSelect={() => setPlanId(plan.id)}
            >
              <PlanQuote
                key={plan.id}
                plan={plan}
                busy={busy && buyingAddon === null}
                onPay={() => void pay({ planId: plan.id, addonIds: [] })}
              />
            </PlanCard>
          ))
        )}
        <AppText variant="caption" tone="muted">
          Payments are processed by Razorpay. Your access starts once the payment is verified.
        </AppText>
      </View>
    </Screen>
  );
}
