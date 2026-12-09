import Ionicons from "@expo/vector-icons/Ionicons";
import type { GroupSummary } from "@repo/contracts";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { AppState, FlatList, Pressable, RefreshControl, StyleSheet, View } from "react-native";
import { AppText, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatShortAgo } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";

const REFRESH_MS = 20_000;

/** The caller's batch groups with last message and unread count; refreshes while on screen. */
export function GroupList() {
  const { colors, spacing } = useAppTheme();
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState<ReturnType<typeof describeError> | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      setGroups(await api.groups.list());
      setError(null);
    } catch (e) {
      setError(describeError(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load();
      }, REFRESH_MS);
      return () => clearInterval(timer);
    }, [load]),
  );

  if (!groups && error)
    return <ErrorState title={error.title} description={error.description} onRetry={load} />;
  if (!groups) return <LoadingState label="Loading groups" />;

  return (
    <FlatList
      data={groups}
      keyExtractor={(g) => g.batchId}
      contentContainerStyle={{ paddingVertical: spacing.sm, flexGrow: 1 }}
      ItemSeparatorComponent={() => (
        <View
          style={{
            height: StyleSheet.hairlineWidth * 2,
            backgroundColor: colors.border,
            marginLeft: spacing.lg + 52 + spacing.md,
          }}
        />
      )}
      refreshControl={
        <RefreshControl
          tintColor={colors.primaryStrong}
          colors={[colors.primaryStrong]}
          refreshing={refreshing}
          onRefresh={async () => {
            setRefreshing(true);
            await load();
            setRefreshing(false);
          }}
        />
      }
      ListEmptyComponent={
        <EmptyState
          icon="chatbubbles-outline"
          title="No groups yet"
          description="When you join a batch, its group appears here."
        />
      }
      renderItem={({ item: g }) => {
        const locked = g.access === "subscription_required";
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${g.name}${g.unreadCount ? `, ${g.unreadCount} unread` : ""}${locked ? ", subscription needed" : ""}`}
            testID={`group-${g.batchId}`}
            onPress={() =>
              router.push({ pathname: "/groups/[batchId]", params: { batchId: g.batchId } })
            }
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: spacing.md,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.md,
              backgroundColor: pressed ? colors.muted : "transparent",
            })}
          >
            <View
              style={{
                width: 52,
                height: 52,
                borderRadius: 26,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: locked ? colors.muted : colors.accent,
              }}
            >
              {locked ? (
                <Ionicons name="lock-closed" size={22} color={colors.mutedForeground} />
              ) : (
                <AppText variant="heading" tone="brand">
                  {g.name.charAt(0).toUpperCase()}
                </AppText>
              )}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View
                style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}
              >
                <AppText variant="bodyStrong" numberOfLines={1} style={{ flex: 1, fontSize: 17 }}>
                  {g.name}
                </AppText>
                {g.lastMessage && !locked ? (
                  <AppText variant="caption" tone="muted">
                    {formatShortAgo(g.lastMessage.createdAt)}
                  </AppText>
                ) : null}
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
                <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                  {locked
                    ? "Subscribe to read and join the conversation"
                    : g.lastMessage
                      ? `${g.lastMessage.authorName}: ${g.lastMessage.preview}`
                      : `${g.memberCount} members · no messages yet`}
                </AppText>
                {g.unreadCount > 0 && !locked ? (
                  <View
                    style={{
                      minWidth: 22,
                      height: 22,
                      borderRadius: 11,
                      paddingHorizontal: 6,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: colors.primary,
                    }}
                  >
                    <AppText
                      variant="caption"
                      tone="onPrimary"
                      style={{ fontWeight: "700" }}
                      testID={`unread-${g.batchId}`}
                    >
                      {g.unreadCount > 99 ? "99+" : g.unreadCount}
                    </AppText>
                  </View>
                ) : null}
              </View>
            </View>
          </Pressable>
        );
      }}
    />
  );
}
