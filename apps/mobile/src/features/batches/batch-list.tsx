import { router } from "expo-router";
import { useCallback } from "react";
import { FlatList, Pressable, View } from "react-native";
import { AppText, EmptyState, ErrorState, LoadingState, StatusBadge } from "@/components/ui";
import { api } from "@/lib/api";
import { formatClock, formatDateTime, formatWeekdays } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

/** Batches the caller teaches or attends (the server scopes the list by role). */
export function BatchList() {
  const { colors, spacing } = useAppTheme();
  const {
    data: batches,
    error,
    reload,
  } = useApiQuery(useCallback(async () => (await api.batches.list({ limit: 50 })).data, []));

  if (error)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!batches) return <LoadingState label="Loading batches" />;

  return (
    <FlatList
      data={batches}
      keyExtractor={(b) => b.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
      ListEmptyComponent={<EmptyState title="No batches yet" />}
      renderItem={({ item: b }) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: "/batches/[batchId]", params: { batchId: b.id } })}
          style={({ pressed }) => ({
            gap: spacing.xs,
            padding: spacing.lg,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: pressed ? colors.muted : colors.card,
          })}
        >
          <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
            <AppText variant="heading" style={{ flex: 1 }}>
              {b.name}
            </AppText>
            <StatusBadge status={b.status} />
          </View>
          <AppText tone="muted">
            {b.primaryInstructor?.name ?? "Instructor to be announced"}
          </AppText>
          {b.schedules.map((s) => (
            <AppText key={s.id} variant="caption">
              {formatWeekdays(s.weekdays)} · {formatClock(s.startTime)} ({b.timeZone})
            </AppText>
          ))}
          <AppText variant="caption" tone="muted">
            Next class: {b.nextSession ? formatDateTime(b.nextSession.startsAt) : "none scheduled"}
          </AppText>
        </Pressable>
      )}
    />
  );
}
