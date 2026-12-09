import type { InboxNotification } from "@repo/contracts";
import { Stack, router } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, View } from "react-native";
import { AppText, Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { formatShortAgo } from "@/lib/format";
import { notificationRoute } from "@/lib/links";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const PAGE = 30;

function Row({
  item,
  onOpen,
}: {
  item: InboxNotification;
  onOpen: (item: InboxNotification) => void;
}) {
  const { colors, spacing } = useAppTheme();
  const unread = item.readAt === null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Unread. " : ""}${item.title}. ${item.body}`}
      onPress={() => onOpen(item)}
      testID={`notification-${item.id}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: 4,
          marginTop: 8,
          backgroundColor: unread ? colors.primary : "transparent",
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
          <AppText variant={unread ? "bodyStrong" : "body"} style={{ flex: 1 }}>
            {item.title}
          </AppText>
          <AppText variant="caption" tone="muted">
            {formatShortAgo(item.createdAt)}
          </AppText>
        </View>
        <AppText tone="muted">{item.body}</AppText>
      </View>
    </Pressable>
  );
}

/** The in-app inbox: the same entries the server pushes, kept for later. */
export function NotificationInbox() {
  const { colors, spacing } = useAppTheme();
  const { data, error, reload, refresh, refreshing, setData } = useApiQuery(
    useCallback(() => api.notifications.list({ limit: PAGE }), []),
  );
  const [loadingMore, setLoadingMore] = useState(false);

  const markRead = useCallback(
    async (body: { ids: string[] } | { all: true }) => {
      const result = await api.notifications.markRead(body).catch(() => null);
      if (!result) return;
      const now = new Date().toISOString();
      setData((prev) =>
        prev
          ? {
              ...prev,
              unreadCount: result.unreadCount,
              data: prev.data.map((n) =>
                n.readAt === null && ("all" in body || body.ids.includes(n.id))
                  ? { ...n, readAt: now }
                  : n,
              ),
            }
          : prev,
      );
    },
    [setData],
  );

  function open(item: InboxNotification) {
    if (item.readAt === null) void markRead({ ids: [item.id] });
    const route = notificationRoute(item.path);
    if (route) router.push(route as never);
  }

  async function loadMore() {
    const cursor = data?.page.nextCursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await api.notifications.list({ limit: PAGE, cursor });
      setData((prev) => (prev ? { ...next, data: [...prev.data, ...next.data] } : next));
    } catch {
      // The list stays as it is; pulling to refresh tries again.
    } finally {
      setLoadingMore(false);
    }
  }

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading notifications" />;

  return (
    <>
      <Stack.Screen
        options={{
          headerRight: () =>
            data.unreadCount > 0 ? (
              <Button
                label="Mark all read"
                variant="ghost"
                size="sm"
                onPress={() => void markRead({ all: true })}
                testID="notifications-read-all"
              />
            ) : null,
        }}
      />
      <FlatList
        data={data.data}
        keyExtractor={(n) => n.id}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={refresh}
            tintColor={colors.primaryStrong}
          />
        }
        renderItem={({ item }) => <Row item={item} onOpen={open} />}
        onEndReached={() => void loadMore()}
        onEndReachedThreshold={0.5}
        ListEmptyComponent={
          <EmptyState
            title="You're all caught up"
            description="Class reminders, batch announcements and payment updates appear here."
          />
        }
      />
    </>
  );
}
