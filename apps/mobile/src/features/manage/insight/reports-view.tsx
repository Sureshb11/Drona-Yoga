import type { SubscriptionReport } from "@repo/contracts";
import { useCallback } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import { AppText, Card, ErrorState, ListGroup, ListRow, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const MONTH = new Intl.DateTimeFormat(undefined, { month: "short" });

function Stat({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const { spacing } = useAppTheme();
  return (
    <Card style={{ flexBasis: "47%", flexGrow: 1, gap: spacing.xs }}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="title" testID={testID}>
        {value}
      </AppText>
    </Card>
  );
}

/** Net revenue per month as plain horizontal bars, with the value written beside each. */
function RevenueBars({ months }: { months: SubscriptionReport["revenueByMonth"] }) {
  const { colors, spacing, shape } = useAppTheme();
  const net = months.map((m) => Math.max(0, m.capturedPaise - m.refundedPaise));
  const max = Math.max(1, ...net);
  return (
    <Card style={{ gap: spacing.sm }}>
      <AppText variant="heading">Revenue by month</AppText>
      {months.map((m, i) => {
        const value = net[i] ?? 0;
        const [y, mo] = m.month.split("-").map(Number);
        return (
          <View
            key={m.month}
            accessible
            accessibilityLabel={`${m.month}: ${formatMoney(value)} from ${m.payments} payments`}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
          >
            <AppText variant="caption" tone="muted" style={{ width: 36 }}>
              {MONTH.format(new Date(y ?? 2000, (mo ?? 1) - 1, 1))}
            </AppText>
            <View style={{ flex: 1, height: 12, justifyContent: "center" }}>
              <View
                style={{
                  width: `${Math.max(value > 0 ? 2 : 0, (value / max) * 100)}%`,
                  height: 12,
                  borderTopRightRadius: shape.pill,
                  borderBottomRightRadius: shape.pill,
                  backgroundColor: colors.primary,
                }}
              />
            </View>
            <AppText variant="caption" style={{ minWidth: 72, textAlign: "right" }}>
              {formatMoney(value)}
            </AppText>
          </View>
        );
      })}
    </Card>
  );
}

/** The subscription report: members, what they hold, the last 30 days and revenue. */
export function ReportsView() {
  const { colors, spacing } = useAppTheme();
  const {
    data: r,
    error,
    reload,
    refresh,
    refreshing,
  } = useApiQuery(useCallback(() => api.adminBilling.report(), []));
  if (error && !r)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!r) return <LoadingState label="Loading report" />;
  const d = r.last30Days;
  return (
    <ScrollView
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.xl }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
    >
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
        <Stat label="Active members" value={String(r.members.active)} testID="report-active" />
        <Stat label="In grace" value={String(r.members.inGrace)} />
        <Stat label="Ending in 7 days" value={String(r.members.expiringIn7Days)} />
        <Stat label="Lapsed, last 30 days" value={String(r.members.lapsedLast30Days)} />
      </View>
      <ListGroup title="Last 30 days">
        <ListRow icon="person-add-outline" label="New members" value={String(d.newMembers)} />
        <ListRow icon="repeat-outline" label="Renewals" value={String(d.renewals)} />
        <ListRow icon="sparkles-outline" label="Add-ons bought" value={String(d.addonPurchases)} />
        <ListRow icon="cash-outline" label="Collected" value={formatMoney(d.capturedPaise)} />
        <ListRow
          icon="return-down-back-outline"
          label="Refunded"
          value={formatMoney(d.refundedPaise)}
        />
        {r.needsReview > 0 ? (
          <ListRow
            icon="alert-circle-outline"
            label="Payments to review"
            value={String(r.needsReview)}
          />
        ) : null}
      </ListGroup>
      {r.revenueByMonth.length ? <RevenueBars months={r.revenueByMonth} /> : null}
      <ListGroup title="Members per plan">
        {r.plans.map((p) => (
          <ListRow key={p.id} icon="pricetag-outline" label={p.name} value={String(p.active)} />
        ))}
        {r.addons.map((a) => (
          <ListRow key={a.id} icon="sparkles-outline" label={a.name} value={String(a.active)} />
        ))}
      </ListGroup>
      <AppText variant="caption" tone="muted">
        Updated {formatDateTime(r.generatedAt)}. Revenue is collected minus refunded.
      </AppText>
    </ScrollView>
  );
}
