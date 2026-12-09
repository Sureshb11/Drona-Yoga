import type { AdminUser, UserRole } from "@repo/contracts";
import { Stack, router } from "expo-router";
import { useCallback, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, RefreshControl, View } from "react-native";
import {
  AppText,
  Avatar,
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
import { formatShortAgo } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useDebounced } from "@/lib/use-debounced";
import { ROLE_LABEL } from "../labels";
import { usePagedList } from "../use-paged-list";

type RoleFilter = UserRole | "all";
const FILTERS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "student", label: "Students" },
  { value: "instructor", label: "Teachers" },
  { value: "super_admin", label: "Admins" },
];

function PersonRow({ user }: { user: AdminUser }) {
  const { colors, spacing, shape } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${user.name}, ${ROLE_LABEL[user.role]}, ${user.status}`}
      onPress={() =>
        router.push({ pathname: "/manage/people/[userId]", params: { userId: user.id } })
      }
      testID={`person-${user.id}`}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: shape.card,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <Avatar name={user.name} size={44} />
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {user.name}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {ROLE_LABEL[user.role]} · {user.email}
        </AppText>
        <AppText variant="caption" tone="muted">
          {user.invitePending
            ? "Invited, hasn't set a password yet"
            : user.lastActiveAt
              ? `Signed in ${formatShortAgo(user.lastActiveAt)}`
              : "Never signed in"}
        </AppText>
      </View>
      {user.status !== "active" ? <StatusBadge status={user.status} /> : null}
    </Pressable>
  );
}

/** Everyone with an account, newest first: search by name or email, filter by role. */
export function PeopleList() {
  const { colors, spacing } = useAppTheme();
  const [q, setQ] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const search = useDebounced(q.trim());
  const fetchPage = useCallback(
    (cursor?: string) =>
      api.admin.listUsers({
        limit: 25,
        cursor,
        q: search || undefined,
        role: role === "all" ? undefined : role,
      }),
    [search, role],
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
              label="Invite teacher"
              size="sm"
              variant="outline"
              onPress={() => router.push("/manage/people/invite")}
              testID="people-invite"
            />
          ),
        }}
      />
      <FlatList
        data={items ?? []}
        keyExtractor={(u) => u.id}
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
            <SearchField
              value={q}
              onChange={setQ}
              placeholder="Search name or email"
              testID="people-search"
            />
            <Chips
              options={FILTERS}
              value={role}
              onChange={(v) => setRole(v as RoleFilter)}
              testID="people-role"
            />
          </View>
        }
        renderItem={({ item }) => <PersonRow user={item} />}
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
            <LoadingState label="Loading people" />
          ) : (
            <EmptyState
              icon="people-outline"
              title={search ? "No one matches" : "No one here yet"}
              description={search ? "Try part of the name or email." : undefined}
            />
          )
        }
      />
    </>
  );
}
