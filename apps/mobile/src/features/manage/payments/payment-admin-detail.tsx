import { useCallback } from "react";
import { View } from "react-native";
import {
  AppText,
  ErrorState,
  ListGroup,
  ListRow,
  LoadingState,
  Notice,
  Screen,
  StatusBadge,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

/** One payment for the admin: what was bought, provider ids, webhook events, access periods. */
export function PaymentAdminDetail({ paymentId }: { paymentId: string }) {
  const { spacing } = useAppTheme();
  const {
    data: p,
    error,
    reload,
  } = useApiQuery(useCallback(() => api.adminBilling.payment(paymentId), [paymentId]));
  if (error && !p)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!p) return <LoadingState label="Loading payment" />;
  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="display">{formatMoney(p.amountPaise)}</AppText>
        <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
          <StatusBadge status={p.status} />
          <AppText tone="muted">{p.receiptNumber}</AppText>
        </View>
      </View>
      {p.reviewReason ? <Notice tone="danger" title={p.reviewReason} /> : null}
      {p.failureReason ? <Notice tone="danger" title={p.failureReason} /> : null}
      <ListGroup title="Student">
        <ListRow icon="person-outline" label={p.student.name} value={p.student.email} />
      </ListGroup>
      <ListGroup title="Bought">
        {p.lines.map((l) => (
          <ListRow
            key={l.refId}
            icon="pricetag-outline"
            label={l.name}
            value={l.kind === "addon" ? "Add-on" : "Plan"}
          />
        ))}
        {p.refundedPaise > 0 ? (
          <ListRow
            icon="return-down-back-outline"
            label="Refunded"
            value={formatMoney(p.refundedPaise)}
          />
        ) : null}
      </ListGroup>
      {p.items.length ? (
        <ListGroup title="Access it gave">
          {p.items.map((i) => (
            <ListRow
              key={i.id}
              icon="ribbon-outline"
              label={i.name}
              value={`${formatDate(i.startsAt)} to ${formatDate(i.endsAt)} · ${i.status}`}
            />
          ))}
        </ListGroup>
      ) : null}
      <ListGroup title="Razorpay">
        <ListRow icon="document-text-outline" label="Order" value={p.providerOrderId} />
        <ListRow icon="card-outline" label="Payment" value={p.providerPaymentId ?? "—"} />
        <ListRow icon="time-outline" label="Created" value={formatDateTime(p.createdAt)} />
      </ListGroup>
      {p.events.length ? (
        <ListGroup title="Webhook events">
          {p.events.map((e) => (
            <ListRow
              key={e.id}
              icon={e.error ? "alert-circle-outline" : "checkmark-circle-outline"}
              label={e.eventType}
              value={`${e.status} · ${formatDateTime(e.receivedAt)}`}
            />
          ))}
        </ListGroup>
      ) : null}
      <AppText variant="caption" tone="muted">
        Refunds are made in the Razorpay dashboard; the webhook records them here.
      </AppText>
    </Screen>
  );
}
