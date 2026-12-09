import type { AttendanceSummary, MyAttendanceEntry } from "@repo/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, RefreshControl, View } from "react-native";
import { AppText, Card, EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { MODE_LABEL } from "@/features/classes/mode";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDateTime, formatDuration, formatPercent } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const PAGE = 25;

function Summary({ summary }: { summary: AttendanceSummary }) {
  const { spacing } = useAppTheme();
  const stats: [string, number][] = [
    ["Present", summary.present],
    ["Partial", summary.partial],
    ["Absent", summary.absent],
    ["Excused", summary.excused],
  ];
  return (
    <Card testID="attendance-summary">
      <AppText variant="eyebrow" tone="muted">
        Attendance rate
      </AppText>
      <AppText variant="display">
        {summary.rate === null ? "–" : formatPercent(summary.rate)}
      </AppText>
      <AppText variant="caption" tone="muted">
        Across {summary.total} recorded class{summary.total === 1 ? "" : "es"}. Partial counts as
        half; excused classes aren&apos;t counted.
      </AppText>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.lg }}>
        {stats.map(([label, value]) => (
          <View key={label} style={{ minWidth: 64 }}>
            <AppText variant="heading">{value}</AppText>
            <AppText variant="caption" tone="muted">
              {label}
            </AppText>
          </View>
        ))}
      </View>
    </Card>
  );
}

function Row({ entry }: { entry: MyAttendanceEntry }) {
  const { colors, spacing } = useAppTheme();
  return (
    <View
      style={{
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.card,
      }}
    >
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>
          {entry.class.title}
        </AppText>
        <StatusBadge status={entry.status} />
      </View>
      <AppText variant="caption" tone="muted">
        {formatDateTime(entry.class.startsAt)} · {entry.batch.name} · {MODE_LABEL[entry.class.mode]}
      </AppText>
      <AppText variant="caption" tone="muted">
        In class {formatDuration(entry.connectedSeconds)} of{" "}
        {formatDuration(entry.scheduledSeconds)}
        {entry.corrected ? " · corrected by your instructor" : ""}
      </AppText>
    </View>
  );
}

/** The student's attendance as the server recorded it from the live room, newest first. */
export function AttendanceView() {
  const { colors, spacing } = useAppTheme();
  const { data, error, reload, refresh, refreshing, setData } = useApiQuery(
    useCallback(() => api.me.attendance({ limit: PAGE }), []),
  );
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  async function loadMore() {
    const cursor = data?.page.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = await api.me.attendance({ limit: PAGE, cursor });
      setData((prev) => (prev ? { ...next, data: [...prev.data, ...next.data] } : next));
    } catch (e) {
      setMoreError(describeError(e).description);
    } finally {
      setLoadingMore(false);
    }
  }

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading attendance" />;

  return (
    <FlatList
      data={data.data}
      keyExtractor={(e) => e.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
      ListHeaderComponent={<Summary summary={data.summary} />}
      renderItem={({ item }) => <Row entry={item} />}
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
        <EmptyState
          title="No attendance yet"
          description="Attendance is recorded automatically when you join a live class."
        />
      }
    />
  );
}
