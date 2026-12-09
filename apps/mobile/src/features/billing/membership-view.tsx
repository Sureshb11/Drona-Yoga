import type { Membership, MembershipItem, PaymentSummary } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback } from "react";
import { Pressable, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  StatusBadge,
} from "@/components/ui";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDate, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { checkoutEnabled } from "./checkout-flag";

const STATE_TEXT: Record<Membership["state"], string> = {
  none: "No membership yet",
  active: "Active",
  grace: "In grace period",
  expired: "Expired",
};

function Period({ item }: { item: MembershipItem }) {
  const { spacing } = useAppTheme();
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong">{item.name}</AppText>
        <AppText variant="caption" tone="muted">
          {formatDate(item.startsAt)} to {formatDate(item.endsAt)}
        </AppText>
      </View>
      <StatusBadge status={item.status} />
    </View>
  );
}

function PaymentRow({ payment }: { payment: PaymentSummary }) {
  const { colors, spacing } = useAppTheme();
  const names = payment.lines.map((l) => l.name).join(", ");
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payment.receiptNumber}, ${names}, ${formatMoney(payment.amountPaise, payment.currency)}, ${payment.status}`}
      onPress={() =>
        router.push({ pathname: "/membership/[paymentId]", params: { paymentId: payment.id } })
      }
      style={({ pressed }) => ({
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>
          {names}
        </AppText>
        <AppText variant="bodyStrong">{formatMoney(payment.amountPaise, payment.currency)}</AppText>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
        <AppText variant="caption" tone="muted">
          {payment.receiptNumber} · {formatDate(payment.createdAt)}
        </AppText>
        <StatusBadge status={payment.status} />
      </View>
    </Pressable>
  );
}

/**
 * The student's membership as the server computes it (status, expiry, add-ons, renewals) and
 * their payments, with the way into checkout when in-app purchase is enabled (D-10).
 */
export function MembershipView() {
  const { spacing } = useAppTheme();
  const { data, error, reload } = useApiQuery(
    useCallback(async () => {
      const [membership, payments] = await Promise.all([
        api.billing.membership(),
        api.billing.payments({ limit: 25 }),
      ]);
      return { membership, payments: payments.data };
    }, []),
  );
  // Back from checkout or a receipt: show the server's latest state.
  useOnRefocus(reload);

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading membership" />;
  const { membership: m, payments } = data;
  const active = m.state === "active" || m.state === "grace";

  return (
    <Screen>
      <Card>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="eyebrow" tone="muted">
            Membership
          </AppText>
          <AppText variant="heading" testID="membership-state">
            {STATE_TEXT[m.state]}
          </AppText>
          {m.current ? (
            <>
              <Period item={m.current} />
              {m.daysLeft !== null && m.state !== "expired" ? (
                <AppText tone="muted">
                  {m.daysLeft === 1 ? "1 day left" : `${m.daysLeft} days left`}
                  {m.upcoming.length > 0 ? ", renewal booked" : ""}
                </AppText>
              ) : null}
            </>
          ) : (
            <AppText tone="muted">Your plan, expiry date and receipts will appear here.</AppText>
          )}
          {checkoutEnabled ? (
            <Button
              label={active ? "Renew or add-ons" : "Choose a plan"}
              variant={active && m.state !== "grace" ? "outline" : "primary"}
              onPress={() => router.push("/membership/plans")}
              testID="membership-plans"
            />
          ) : (
            <AppText variant="caption" tone="muted">
              Plans are available on our website.
            </AppText>
          )}
        </View>
      </Card>
      {m.upcoming.length > 0 ? (
        <Card>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="heading">Renewals</AppText>
            {m.upcoming.map((item) => (
              <Period key={item.id} item={item} />
            ))}
          </View>
        </Card>
      ) : null}
      {m.addons.length > 0 ? (
        <Card>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="heading">Add-ons</AppText>
            {m.addons.map((item) => (
              <Period key={item.id} item={item} />
            ))}
          </View>
        </Card>
      ) : null}
      <View style={{ gap: spacing.sm }}>
        <AppText variant="heading">Payments</AppText>
        {payments.length === 0 ? (
          <EmptyState title="No payments yet" />
        ) : (
          payments.map((p) => <PaymentRow key={p.id} payment={p} />)
        )}
      </View>
    </Screen>
  );
}
