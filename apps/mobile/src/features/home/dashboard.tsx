import Ionicons from "@expo/vector-icons/Ionicons";
import type { ClassListItem, Membership } from "@repo/contracts";
import { router } from "expo-router";
import { type ComponentProps, useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AppText,
  Avatar,
  Button,
  Card,
  ErrorState,
  Skeleton,
  SkeletonCard,
  StatusBadge,
} from "@/components/ui";
import { useSession } from "@/features/auth/auth-provider";
import { MODE_LABEL } from "@/features/classes/mode";
import { AdminSummary } from "@/features/manage/admin-summary";
import { useOnForeground } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDay, formatStartsIn, formatTimeRange } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { buildWeek, type WeekSummary } from "./week";

const WEEK_MS = 7 * 86_400_000;
type IconName = ComponentProps<typeof Ionicons>["name"];

interface DashboardData {
  classes: ClassListItem[];
  membership: Membership | null;
  week: WeekSummary;
  unread: number;
}

function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

const openClass = (item: ClassListItem) =>
  router.push({ pathname: "/classes/[classId]", params: { classId: item.id } });

/** Re-renders every 30 s so "in 12 min" stays true while the screen is open. */
function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Round icon button for the header (notifications), with an unread count. */
function HeaderIconButton({
  icon,
  label,
  count = 0,
  onPress,
  testID,
}: {
  icon: IconName;
  label: string;
  count?: number;
  onPress: () => void;
  testID?: string;
}) {
  const { colors, elevation } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={count ? `${label}, ${count} unread` : label}
      onPress={onPress}
      testID={testID}
      hitSlop={6}
      style={({ pressed }) => [
        {
          width: 46,
          height: 46,
          borderRadius: 23,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: pressed ? colors.muted : colors.card,
        },
        elevation(1),
      ]}
    >
      <Ionicons name={icon} size={22} color={colors.foreground} />
      {count > 0 ? (
        <View
          style={{
            position: "absolute",
            top: 6,
            right: 6,
            minWidth: 18,
            height: 18,
            paddingHorizontal: 4,
            borderRadius: 9,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.destructive,
            borderWidth: 2,
            borderColor: colors.card,
          }}
        >
          <AppText
            style={{
              color: colors.destructiveForeground,
              fontSize: 10,
              lineHeight: 12,
              fontWeight: "700",
            }}
          >
            {count > 9 ? "9+" : count}
          </AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

/** Monday to Sunday: what was attended, missed or is coming, as the server recorded it. */
function WeekCard({ week }: { week: WeekSummary }) {
  const { colors, spacing, shape, ink } = useAppTheme();
  return (
    <View
      testID="home-week"
      style={{
        backgroundColor: colors.card,
        borderRadius: shape.card,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing.lg,
        gap: spacing.md,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.sm }}>
        <AppText variant="bodyStrong" style={{ flex: 1 }}>
          This week
        </AppText>
        <AppText variant="caption" tone="muted">
          {week.counted > 0 ? (
            <>
              <AppText variant="caption" tone="success" style={{ fontWeight: "700" }}>
                {week.attended} of {week.counted}
              </AppText>{" "}
              classes attended
            </>
          ) : (
            "Nothing recorded yet"
          )}
        </AppText>
      </View>
      <View style={{ flexDirection: "row" }}>
        {week.days.map((d) => {
          const filled = d.today;
          const done = d.mark === "attended";
          const dot =
            d.mark === "attended"
              ? colors.success
              : d.mark === "class"
                ? colors.primary
                : d.mark === "missed"
                  ? colors.mutedForeground
                  : "transparent";
          return (
            <View
              key={d.key}
              accessible
              accessibilityLabel={`${d.date}${d.today ? ", today" : ""}${
                d.mark === "attended"
                  ? ", attended"
                  : d.mark === "missed"
                    ? ", missed"
                    : d.mark === "class"
                      ? ", class"
                      : ""
              }`}
              style={{ flex: 1, alignItems: "center", gap: 4 }}
            >
              <AppText variant="caption" tone="muted" style={{ fontWeight: "600" }}>
                {d.label}
              </AppText>
              <View
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 18,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: filled ? ink.bg : done ? colors.muted : "transparent",
                }}
              >
                <AppText
                  variant="bodyStrong"
                  style={{ color: filled ? ink.fg : done ? colors.success : colors.foreground }}
                >
                  {d.date}
                </AppText>
              </View>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dot }} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

/** The one thing a student opens the app for: their next (or live) class, on the ink card. */
export function NextClassCard({
  item,
  now,
  selfId,
}: {
  item: ClassListItem;
  now: Date;
  selfId?: string;
}) {
  const { colors, shape, spacing, elevation, ink } = useAppTheme();
  const live = item.status === "live";
  const host = item.role === "host";
  // Admins may host any class; only the batch teacher reads "You teach this class".
  const teaching = host && (!item.instructor || item.instructor.id === selfId);
  return (
    <View
      testID="home-next-class"
      style={[
        {
          backgroundColor: ink.bg,
          borderRadius: shape.sheet,
          padding: spacing.xl,
          gap: spacing.lg,
        },
        elevation(2),
      ]}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        {live ? (
          <StatusBadge status="live" />
        ) : (
          <AppText variant="eyebrow" style={{ color: ink.brand }}>
            Next class
          </AppText>
        )}
        <View style={{ flex: 1 }} />
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 5,
            borderRadius: shape.pill,
            backgroundColor: ink.raised,
          }}
        >
          <Ionicons name="time-outline" size={14} color={ink.fg} />
          <AppText variant="caption" style={{ color: ink.fg, fontWeight: "700" }}>
            {live ? "Happening now" : formatStartsIn(item.startsAt, now)}
          </AppText>
        </View>
      </View>
      <View style={{ gap: 6 }}>
        <AppText variant="title" style={{ color: ink.fg }} numberOfLines={2}>
          {item.title}
        </AppText>
        <AppText style={{ color: ink.muted }}>
          {formatDay(item.startsAt, now)} · {formatTimeRange(item.startsAt, item.endsAt)} ·{" "}
          {MODE_LABEL[item.mode]}
        </AppText>
      </View>
      {item.instructor || item.batch.name !== item.title ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
          <Avatar
            name={item.instructor?.name ?? item.batch.name}
            size={38}
            background={colors.accent}
          />
          <View style={{ flex: 1 }}>
            <AppText variant="bodyStrong" style={{ color: ink.fg }} numberOfLines={1}>
              {teaching ? "You teach this class" : (item.instructor?.name ?? item.batch.name)}
            </AppText>
            <AppText variant="caption" style={{ color: ink.muted }} numberOfLines={1}>
              {teaching || !item.instructor
                ? item.batch.name
                : host
                  ? "You can host this class"
                  : "Your teacher"}
            </AppText>
          </View>
        </View>
      ) : null}
      <Button
        label={
          live
            ? teaching
              ? "Open your class"
              : host
                ? "Open class"
                : "Join now"
            : "Get ready to join"
        }
        size="lg"
        fullWidth
        icon={<Ionicons name="videocam" size={20} color={colors.primaryForeground} />}
        onPress={() => openClass(item)}
        testID="home-join"
      />
    </View>
  );
}

/** A later class: a date tile and one line, like a calendar list. */
function CompactClassRow({ item }: { item: ClassListItem }) {
  const { colors, spacing, shape } = useAppTheme();
  const start = new Date(item.startsAt);
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(start);
  return (
    <Pressable
      testID={`class-${item.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${formatDay(item.startsAt)}, ${formatTimeRange(item.startsAt, item.endsAt)}`}
      onPress={() => openClass(item)}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        padding: spacing.md,
        borderRadius: shape.card,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: pressed ? colors.muted : colors.card,
      })}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: shape.control,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: colors.accent,
        }}
      >
        <AppText variant="caption" tone="brand" style={{ fontWeight: "800", lineHeight: 14 }}>
          {weekday.toUpperCase()}
        </AppText>
        <AppText variant="heading" tone="brand" style={{ lineHeight: 22 }}>
          {start.getDate()}
        </AppText>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {item.title}
        </AppText>
        <AppText variant="caption" tone="muted" numberOfLines={1}>
          {formatTimeRange(item.startsAt, item.endsAt)}
          {item.instructor ? ` · ${item.instructor.name}` : ""}
        </AppText>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
    </Pressable>
  );
}

/** Only shown when the membership needs attention; an active plan lives in its tile. */
function MembershipAlert({ membership }: { membership: Membership }) {
  const { spacing } = useAppTheme();
  const { state, daysLeft } = membership;
  return (
    <Card>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          {state === "grace" ? "Your plan has ended" : "No active membership"}
        </AppText>
        {state !== "none" ? <StatusBadge status={state} /> : null}
      </View>
      <AppText tone="muted">
        {state === "grace"
          ? `Renew within ${daysLeft ?? 0} days to keep your place in your batch.`
          : "Choose a plan to join live classes with your batch."}
      </AppText>
      <Button
        label={state === "grace" ? "Renew" : "Choose a plan"}
        fullWidth
        onPress={() => router.push("/membership/plans")}
        testID="home-plans"
      />
    </Card>
  );
}

function DashboardSkeleton() {
  const { spacing } = useAppTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading your day"
      style={{ gap: spacing.lg }}
    >
      <Skeleton height={120} radius={20} />
      <Skeleton height={240} radius={28} />
      <Skeleton width="40%" height={14} />
      <SkeletonCard lines={1} />
      <SkeletonCard lines={1} />
    </View>
  );
}

/** Home: the week, the next class, then what is coming. All data comes from the API. */
export function Dashboard() {
  const { spacing, colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { user } = useSession();
  const student = user.role === "student";
  const now = useNow();

  const { data, error, reload, refresh, refreshing } = useApiQuery(
    useCallback(async (): Promise<DashboardData> => {
      const from = Date.now();
      const [classes, membership, attendance, inbox] = await Promise.all([
        api.classes.list({
          from: new Date(from - 3 * 60 * 60 * 1000).toISOString(),
          to: new Date(from + WEEK_MS).toISOString(),
        }),
        student ? api.billing.membership() : Promise.resolve(null),
        student ? api.me.attendance({ limit: 20 }).catch(() => null) : Promise.resolve(null),
        api.notifications.list({ limit: 1 }).catch(() => null),
      ]);
      const upcoming = classes
        .filter((c) => c.status === "live" || c.status === "scheduled")
        .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
      return {
        classes: upcoming,
        membership,
        week: buildWeek(
          new Date(),
          (attendance?.data ?? []).map((e) => ({ startsAt: e.class.startsAt, status: e.status })),
          upcoming,
        ),
        unread: inbox?.unreadCount ?? 0,
      };
    }, [student]),
  );
  useOnForeground(reload);

  const firstName = user.name.split(" ")[0] ?? user.name;
  const live = data?.classes.filter((c) => c.status === "live") ?? [];
  const next = live[0] ?? data?.classes.find((c) => c.status === "scheduled");
  const later = (data?.classes ?? []).filter((c) => c !== next).slice(0, 3);
  const membership = data?.membership;
  const activePlan =
    membership && (membership.state === "active" || membership.state === "grace")
      ? membership
      : null;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{
        paddingTop: insets.top + spacing.md,
        paddingHorizontal: spacing.lg,
        paddingBottom: spacing.xl,
        gap: spacing.lg,
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
          colors={[colors.primaryStrong]}
          progressViewOffset={insets.top}
        />
      }
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <Avatar name={user.name} size={46} />
        <View style={{ flex: 1 }}>
          <AppText tone="muted">{greeting(now)}</AppText>
          <AppText variant="title" numberOfLines={1}>
            {firstName}
          </AppText>
        </View>
        <HeaderIconButton
          icon="notifications-outline"
          label="Notifications"
          count={data?.unread ?? 0}
          onPress={() => router.push("/notifications")}
          testID="home-unread"
        />
      </View>

      {error && !data ? (
        <ErrorState title={error.title} description={error.description} onRetry={reload} />
      ) : !data ? (
        <DashboardSkeleton />
      ) : (
        <>
          {student ? <WeekCard week={data.week} /> : null}
          {user.role === "super_admin" ? <AdminSummary /> : null}
          {next ? (
            <NextClassCard item={next} now={now} selfId={user?.id} />
          ) : (
            <Card style={{ alignItems: "center", paddingVertical: spacing.xl }}>
              <Ionicons name="calendar-clear-outline" size={32} color={colors.primaryStrong} />
              <AppText variant="heading">No classes this week</AppText>
              <AppText tone="muted" style={{ textAlign: "center" }}>
                New classes for your batches will show up here.
              </AppText>
            </Card>
          )}

          {membership && !activePlan ? <MembershipAlert membership={membership} /> : null}

          {later.length ? (
            <View style={{ gap: spacing.sm }}>
              <View style={{ flexDirection: "row", alignItems: "center" }}>
                <AppText variant="heading" style={{ flex: 1 }}>
                  Coming up
                </AppText>
                <Button
                  label="See all"
                  variant="ghost"
                  size="sm"
                  onPress={() => router.push("/classes")}
                />
              </View>
              {later.map((c) => (
                <CompactClassRow key={c.id} item={c} />
              ))}
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}
