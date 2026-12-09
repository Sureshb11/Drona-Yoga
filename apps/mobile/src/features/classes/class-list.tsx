import type { ClassListItem } from "@repo/contracts";
import { useCallback, useMemo } from "react";
import { RefreshControl, SectionList } from "react-native";
import { AppText, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { useOnForeground } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDay, sameDay } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { ClassRow } from "./class-row";

const DAY = 86_400_000;
/** The list covers classes that started in the last few hours through the next two weeks. */
const LOOK_BACK_MS = 6 * 60 * 60 * 1000;
const LOOK_AHEAD_MS = 14 * DAY;

export function groupByDay(items: ClassListItem[]): { title: string; data: ClassListItem[] }[] {
  const sections: { title: string; data: ClassListItem[] }[] = [];
  let lastStart: string | null = null;
  for (const item of items) {
    const last = sections.at(-1);
    if (last && lastStart && sameDay(lastStart, item.startsAt)) last.data.push(item);
    else sections.push({ title: formatDay(item.startsAt), data: [item] });
    lastStart = item.startsAt;
  }
  return sections;
}

/** Upcoming classes across the caller's batches (the server scopes them by role and enrolment). */
export function ClassList() {
  const { colors, spacing } = useAppTheme();
  const { data, error, reload, refresh, refreshing } = useApiQuery(
    useCallback(() => {
      const now = Date.now();
      return api.classes.list({
        from: new Date(now - LOOK_BACK_MS).toISOString(),
        to: new Date(now + LOOK_AHEAD_MS).toISOString(),
      });
    }, []),
  );
  useOnForeground(reload);

  const sections = useMemo(
    () =>
      groupByDay(
        (data ?? [])
          .filter(
            (c) => c.status === "live" || c.status === "scheduled" || c.status === "cancelled",
          )
          .sort((a, b) => a.startsAt.localeCompare(b.startsAt)),
      ),
    [data],
  );

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading classes" />;

  return (
    <SectionList
      sections={sections}
      keyExtractor={(c) => c.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
      stickySectionHeadersEnabled={false}
      renderSectionHeader={({ section }) => (
        <AppText variant="eyebrow" tone="muted" style={{ marginTop: spacing.sm }}>
          {section.title}
        </AppText>
      )}
      renderItem={({ item }) => <ClassRow item={item} />}
      ListEmptyComponent={
        <EmptyState
          title="No classes in the next two weeks"
          description="When your batch has classes scheduled, they appear here."
        />
      }
    />
  );
}
