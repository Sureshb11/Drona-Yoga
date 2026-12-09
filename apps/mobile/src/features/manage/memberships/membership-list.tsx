import type { AdminSubscriptionItem } from "@repo/contracts";
import { Stack, router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import {
  ActionSheet,
  AppText,
  Button,
  Chips,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  ReasonSheet,
  SearchField,
  StatusBadge,
} from "@/components/ui";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useDebounced } from "@/lib/use-debounced";
import { usePagedList } from "../use-paged-list";

type Filter = "active" | "grace" | "expiring" | "expired" | "all";
const FILTERS: { value: Filter; label: string }[] = [
  { value: "active", label: "Active" },
  { value: "expiring", label: "Ending in 14 days" },
  { value: "grace", label: "In grace" },
  { value: "expired", label: "Ended" },
  { value: "all", label: "All" },
];
const EXTEND_DAYS = [7, 14, 30, 90];
const SOURCE: Record<AdminSubscriptionItem["source"], string> = {
  purchase: "Paid",
  complimentary: "Given by admin",
  admin_adjustment: "Adjusted",
};

function ItemRow({ item, onPress }: { item: AdminSubscriptionItem; onPress: () => void }) {
  const { colors, spacing, shape } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.student.name}, ${item.name}, ${item.status}`}
      onPress={onPress}
      testID={`membership-${item.id}`}
      style={({ pressed }) => ({
        gap: 2,
        padding: spacing.md,
        borderRadius: shape.card,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
          {item.student.name}
        </AppText>
        <StatusBadge status={item.status} />
      </View>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {item.kind === "addon" ? "Add-on: " : ""}
        {item.name} · {SOURCE[item.source]}
      </AppText>
      <AppText variant="caption" tone="muted">
        {formatDate(item.startsAt)} to {formatDate(item.endsAt)}
      </AppText>
    </Pressable>
  );
}

/** Every plan and add-on period, newest first; extend a plan by days with a reason. */
export function MembershipList() {
  const { colors, spacing } = useAppTheme();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("active");
  const search = useDebounced(q.trim());
  const fetchPage = useCallback(
    (cursor?: string) =>
      api.adminBilling.subscriptions({
        limit: 25,
        cursor,
        q: search || undefined,
        status:
          filter === "active" || filter === "grace" || filter === "expired"
            ? filter
            : filter === "expiring"
              ? "active"
              : undefined,
        expiringWithinDays: filter === "expiring" ? 14 : undefined,
      }),
    [search, filter],
  );
  const { items, error, reload, refresh, refreshing, loadMore, loadingMore, moreError } =
    usePagedList(fetchPage);
  useOnRefocus(reload);
  const [picked, setPicked] = useState<AdminSubscriptionItem | null>(null);
  // The action sheet closes itself before running an action, so the choice outlives it.
  const [choosing, setChoosing] = useState(false);
  const [days, setDays] = useState<number | null>(null);
  const [done, setDone] = useState<string | null>(null);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Button
              label="Give"
              size="sm"
              variant="outline"
              onPress={() => router.push("/manage/memberships/grant")}
              testID="memberships-grant"
            />
          ),
        }}
      />
      <FlatList
        data={items ?? []}
        keyExtractor={(i) => i.id}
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
            <SearchField value={q} onChange={setQ} placeholder="Student name or email" />
            <Chips options={FILTERS} value={filter} onChange={(v) => setFilter(v as Filter)} />
            {done ? <Notice tone="success" title={done} testID="memberships-done" /> : null}
          </View>
        }
        renderItem={({ item }) => (
          <ItemRow
            item={item}
            onPress={() => {
              setPicked(item);
              setChoosing(true);
            }}
          />
        )}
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
            <LoadingState label="Loading memberships" />
          ) : (
            <EmptyState
              icon="ribbon-outline"
              title="Nothing here"
              description="Give a student a membership after they pay you directly."
              action={
                <Button
                  label="Give a membership"
                  onPress={() => router.push("/manage/memberships/grant")}
                />
              }
            />
          )
        }
      />
      <ActionSheet
        visible={choosing}
        onClose={() => setChoosing(false)}
        title={picked ? `${picked.student.name} · ${picked.name}` : undefined}
        description={
          picked?.kind === "addon"
            ? "Add-ons end with their plan: extend the plan to extend them."
            : "Extending moves the end date and the add-ons that end with it."
        }
        actions={
          picked?.kind === "plan"
            ? EXTEND_DAYS.map((d) => ({
                label: `Add ${d} days`,
                icon: "add-circle-outline" as const,
                onPress: () => setDays(d),
                testID: `membership-extend-${d}`,
              }))
            : []
        }
      />
      <ReasonSheet
        visible={picked !== null && days !== null}
        onClose={() => {
          setDays(null);
          setPicked(null);
        }}
        title={picked && days ? `Add ${days} days for ${picked.student.name}?` : ""}
        confirmLabel="Extend"
        onConfirm={async (reason) => {
          if (!picked || !days) return;
          await api.adminBilling.extend(picked.id, { days, reason });
          setDone(`${picked.student.name}'s ${picked.name} now runs ${days} days longer.`);
          reload();
        }}
        testID="membership-extend"
      />
    </>
  );
}
