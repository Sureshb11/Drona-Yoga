import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  StatusBadge,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

/** While Razorpay confirms the capture, ask the server again every few seconds (about 2 minutes). */
const POLL_MS = 3_000;
const POLL_TRIES = 40;

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  const { spacing } = useAppTheme();
  const variant = strong ? "bodyStrong" : "body";
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.md }}>
      <AppText variant={variant} style={{ flex: 1 }}>
        {label}
      </AppText>
      <AppText variant={variant}>{value}</AppText>
    </View>
  );
}

/** One payment: its verified status and, once captured, the receipt. */
export function PaymentDetailView({ paymentId }: { paymentId: string }) {
  const { spacing } = useAppTheme();
  const {
    data: p,
    error,
    reload,
  } = useApiQuery(useCallback(() => api.billing.payment(paymentId), [paymentId]));
  const [tries, setTries] = useState(0);
  const pending = p?.status === "pending";

  useEffect(() => {
    if (!pending || tries >= POLL_TRIES) return;
    const timer = setTimeout(() => {
      setTries((n) => n + 1);
      reload();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, tries, reload]);

  if (error && !p)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!p) return <LoadingState label="Loading payment" />;
  const r = p.receipt;

  return (
    <Screen>
      <Card>
        <View style={{ gap: spacing.sm }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {p.receiptNumber}
            </AppText>
            <StatusBadge status={p.status} />
          </View>
          <AppText tone="muted">{formatDateTime(p.createdAt)}</AppText>
          {p.status === "pending" ? (
            <>
              <AppText>
                {tries < POLL_TRIES
                  ? "Confirming your payment with Razorpay. Access starts only after it is verified."
                  : "Still waiting for confirmation. If money left your account, it will show here once Razorpay confirms it."}
              </AppText>
              <Button
                label="Check again"
                variant="outline"
                onPress={() => {
                  setTries(0);
                  reload();
                }}
              />
            </>
          ) : null}
          {p.failureReason ? <AppText tone="danger">{p.failureReason}</AppText> : null}
        </View>
      </Card>
      <Card>
        <View style={{ gap: spacing.sm }}>
          <AppText variant="heading">{r ? "Receipt" : "Items"}</AppText>
          {p.lines.map((line) => (
            <View key={`${line.kind}-${line.refId}`} style={{ gap: 2 }}>
              <Row label={line.name} value={formatMoney(line.amountPaise, p.currency)} />
              <AppText variant="caption" tone="muted">
                {line.detail}
              </AppText>
            </View>
          ))}
          <Row label="Total" value={formatMoney(p.amountPaise, p.currency)} strong />
          {p.refundedPaise > 0 ? (
            <Row label="Refunded" value={formatMoney(p.refundedPaise, p.currency)} />
          ) : null}
        </View>
      </Card>
      {r ? (
        <Card>
          <View style={{ gap: spacing.sm }}>
            <AppText variant="heading">Access</AppText>
            {r.periods.map((period) => (
              <Row
                key={`${period.name}-${period.startsAt}`}
                label={period.name}
                value={`${formatDate(period.startsAt)} to ${formatDate(period.endsAt)}`}
              />
            ))}
            <AppText variant="caption" tone="muted">
              Billed to {r.billedTo.name} ({r.billedTo.email}) by {r.issuer}.
              {r.providerPaymentId ? ` Payment reference ${r.providerPaymentId}.` : ""}
            </AppText>
            <AppText variant="caption" tone="muted">
              {r.taxNote}
            </AppText>
          </View>
        </Card>
      ) : null}
    </Screen>
  );
}
