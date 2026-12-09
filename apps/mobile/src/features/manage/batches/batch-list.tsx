import type { BatchStatus, BatchSummary } from "@repo/contracts";
import { Stack, router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import {
  AppText,
  Button,
  Chips,
  EmptyState,
  ErrorState,
  LoadingState,
  SearchField,
  StatusBadge,
} from "@/components/ui";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useDebounced } from "@/lib/use-debounced";
import { usePagedList } from "../use-paged-list";

type StatusFilter = BatchStatus | "all";
const FILTERS: { value: StatusFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Drafts" },
  { value: "archived", label: "Archived" },
];

function BatchRow({ batch }: { batch: BatchSummary }) {
  const { colors, spacing, shape } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${batch.name}, ${batch.status}`}
      onPress={() =>
        router.push({ pathname: "/manage/batches/[batchId]", params: { batchId: batch.id } })
      }
      testID={`batch-${batch.id}`}
      style={({ pressed }) => ({
        gap: spacing.xs,
        padding: spacing.lg,
        borderRadius: shape.card,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <AppText variant="heading" numberOfLines={1} style={{ flex: 1 }}>
          {batch.name}
        </AppText>
        <StatusBadge status={batch.status} />
      </View>
      <AppText variant="caption" tone="muted">
        {batch.activeStudents} of {batch.capacity} students ·{" "}
        {batch.primaryInstructor ? batch.primaryInstructor.name : "No teacher yet"}
      </AppText>
      <AppText variant="caption" tone="muted">
        {batch.nextSession
          ? `Next class ${formatDateTime(batch.nextSession.startsAt)}`
          : batch.schedules.length
            ? "No class in the next weeks"
            : "No schedule yet"}
      </AppText>
    </Pressable>
  );
}

/** Every batch for the admin, with search and a status filter, and "New batch". */
export function ManageBatchList() {
  const { colors, spacing } = useAppTheme();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const search = useDebounced(q.trim());
  const fetchPage = useCallback(
    (cursor?: string) =>
      api.batches.list({
        limit: 25,
        cursor,
        q: search || undefined,
        status: status === "all" ? undefined : status,
      }),
    [search, status],
  );
  const { items, error, reload, refresh, refreshing, loadMore, loadingMore, moreError } =
    usePagedList(fetchPage);
  useOnRefocus(reload);

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Button
              label="New batch"
              size="sm"
              variant="outline"
              onPress={() => router.push("/manage/batches/new")}
              testID="batches-new"
            />
          ),
        }}
      />
      <FlatList
        data={items ?? []}
        keyExtractor={(b) => b.id}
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
            <SearchField value={q} onChange={setQ} placeholder="Search batches" />
            <Chips
              options={FILTERS}
              value={status}
              onChange={(v) => setStatus(v as StatusFilter)}
            />
          </View>
        }
        renderItem={({ item }) => <BatchRow batch={item} />}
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
            <LoadingState label="Loading batches" />
          ) : (
            <EmptyState
              icon="albums-outline"
              title={search ? "No batch matches" : "No batches yet"}
              description={
                search ? undefined : "Create one, add a teacher and students, then a schedule."
              }
              action={
                search ? undefined : (
                  <Button label="New batch" onPress={() => router.push("/manage/batches/new")} />
                )
              }
            />
          )
        }
      />
    </>
  );
}
