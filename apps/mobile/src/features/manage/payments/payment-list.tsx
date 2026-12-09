import type { AdminPayment, PaymentStatus } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import {
  AppText,
  Chips,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  SearchField,
  StatusBadge,
} from "@/components/ui";
import { checkoutEnabled } from "@/features/billing/checkout-flag";
import { api } from "@/lib/api";
import { formatDateTime, formatMoney } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useDebounced } from "@/lib/use-debounced";
import { usePagedList } from "../use-paged-list";

type Filter = PaymentStatus | "all" | "review";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "captured", label: "Paid" },
  { value: "review", label: "Needs review" },
  { value: "failed", label: "Failed" },
  { value: "refunded", label: "Refunded" },
];

function PaymentRow({ payment }: { payment: AdminPayment }) {
  const { colors, spacing, shape } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${payment.student.name}, ${formatMoney(payment.amountPaise)}, ${payment.status}`}
      onPress={() =>
        router.push({ pathname: "/manage/payments/[paymentId]", params: { paymentId: payment.id } })
      }
      style={({ pressed }) => ({
        gap: 2,
        padding: spacing.md,
        borderRadius: shape.card,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
          {payment.student.name}
        </AppText>
        <AppText variant="bodyStrong">{formatMoney(payment.amountPaise)}</AppText>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
          {payment.lines.map((l) => l.name).join(" + ")} · {formatDateTime(payment.createdAt)}
        </AppText>
        <StatusBadge status={payment.status} />
      </View>
      {payment.reviewReason ? (
        <AppText variant="caption" tone="danger">
          {payment.reviewReason}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** Online payments, newest first (read-only: refunds are made in the Razorpay dashboard). */
export function PaymentList() {
  const { colors, spacing } = useAppTheme();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const search = useDebounced(q.trim());
  const fetchPage = useCallback(
    (cursor?: string) =>
      api.adminBilling.payments({
        limit: 25,
        cursor,
        q: search || undefined,
        status: filter === "all" || filter === "review" ? undefined : filter,
        needsReview: filter === "review" ? "true" : undefined,
      }),
    [search, filter],
  );
  const { items, error, reload, refresh, refreshing, loadMore, loadingMore, moreError } =
    usePagedList(fetchPage);

  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(p) => p.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
      ListHeaderComponent={
        <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
          {checkoutEnabled ? null : (
            <Notice
              tone="info"
              title="Online payments are switched off. Students pay you directly and you give the membership."
            />
          )}
          <SearchField value={q} onChange={setQ} placeholder="Name, email or receipt" />
          <Chips options={FILTERS} value={filter} onChange={(v) => setFilter(v as Filter)} />
        </View>
      }
      renderItem={({ item }) => <PaymentRow payment={item} />}
      onEndReached={() => void loadMore()}
      onEndReachedThreshold={0.5}
      ListFooterComponent={
        loadingMore ? (
          <ActivityIndicator color={colors.primaryStrong} />
        ) : moreError ? (
          <AppText tone="danger">{moreError}</AppText>
        ) : undefined
      }
      ListEmptyComponent={
        error ? (
          <ErrorState title={error.title} description={error.description} onRetry={reload} />
        ) : !items ? (
          <LoadingState label="Loading payments" />
        ) : (
          <EmptyState icon="receipt-outline" title="No payments" />
        )
      }
    />
  );
}
