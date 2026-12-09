import type { AuditLogEntry } from "@repo/contracts";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import { AppText, EmptyState, ErrorState, LoadingState, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { usePagedList } from "../use-paged-list";

/** "user.role_changed" → "User role changed". */
export function describeAction(action: string): string {
  const text = action.replace(/[._]/g, " ").trim();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function changeSummary(entry: AuditLogEntry): string | null {
  const after = entry.after;
  if (!after || typeof after !== "object") return null;
  const parts = Object.entries(after as Record<string, unknown>)
    .filter(([, v]) => v === null || ["string", "number", "boolean"].includes(typeof v))
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v)}`);
  return parts.length ? parts.join(" · ") : null;
}

function Row({ entry }: { entry: AuditLogEntry }) {
  const { colors, spacing, shape } = useAppTheme();
  const [open, setOpen] = useState(false);
  const summary = changeSummary(entry);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen((o) => !o)}
      style={({ pressed }) => ({
        gap: 2,
        padding: spacing.md,
        borderRadius: shape.card,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <AppText variant="bodyStrong">{describeAction(entry.action)}</AppText>
      <AppText variant="caption" tone="muted">
        {formatDateTime(entry.createdAt)} · {entry.entityType}
        {entry.actorId ? "" : " · system"}
      </AppText>
      {summary ? (
        <AppText variant="caption" numberOfLines={open ? undefined : 2}>
          {summary}
        </AppText>
      ) : null}
      {open ? (
        <AppText variant="caption" tone="muted" selectable>
          {JSON.stringify({ before: entry.before, after: entry.after }, null, 2)}
        </AppText>
      ) : null}
    </Pressable>
  );
}

/** Every audited change, newest first; optionally for one record (from its History link). */
export function AuditLog({ entityType, entityId }: { entityType?: string; entityId?: string }) {
  const { colors, spacing } = useAppTheme();
  const fetchPage = useCallback(
    (cursor?: string) => api.admin.listAuditLogs({ limit: 30, cursor, entityType, entityId }),
    [entityType, entityId],
  );
  const { items, error, reload, refresh, refreshing, loadMore, loadingMore, moreError } =
    usePagedList(fetchPage);
  return (
    <FlatList
      data={items ?? []}
      keyExtractor={(e) => e.id}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
      ListHeaderComponent={
        entityId ? (
          <View style={{ marginBottom: spacing.sm }}>
            <Notice tone="info" title="Showing the history of one record." />
          </View>
        ) : undefined
      }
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
        error ? (
          <ErrorState title={error.title} description={error.description} onRetry={reload} />
        ) : !items ? (
          <LoadingState label="Loading audit log" />
        ) : (
          <EmptyState icon="shield-checkmark-outline" title="Nothing recorded yet" />
        )
      }
    />
  );
}
