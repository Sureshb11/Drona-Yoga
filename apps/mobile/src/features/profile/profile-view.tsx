import Ionicons from "@expo/vector-icons/Ionicons";
import type { Membership, MyAttendancePage } from "@repo/contracts";
import Constants from "expo-constants";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Linking, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActionSheet,
  AppText,
  Avatar,
  ErrorState,
  ListGroup,
  ListRow,
  LoadingState,
} from "@/components/ui";
import { useAuth } from "@/features/auth/auth-provider";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { formatDate, formatPercent } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const ROLE_LABEL = { student: "Student", instructor: "Instructor", super_admin: "Admin" } as const;
const LEVEL_LABEL = { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced" };

// Licensed artwork recoloured to the brand by scripts/recolor-illustrations.mjs.
const COVER_ART = require("../../../assets/illustrations/profile-cover.jpg") as number;

/** Attendance rate as the server computed it, and the last ten recorded classes. */
function PracticeCard({ attendance }: { attendance: MyAttendancePage }) {
  const { colors, spacing, shape } = useAppTheme();
  const { summary } = attendance;
  const recent = attendance.data.slice(0, 10).reverse();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Attendance ${summary.rate === null ? "not recorded yet" : formatPercent(summary.rate)}. Open attendance history`}
      onPress={() => router.push("/attendance")}
      testID="profile-attendance"
      style={({ pressed }) => ({
        backgroundColor: pressed ? colors.muted : colors.card,
        borderRadius: shape.card,
        borderWidth: 1,
        borderColor: colors.border,
        padding: spacing.lg,
        gap: spacing.md,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.lg }}>
        <View
          style={{
            width: 76,
            height: 76,
            borderRadius: 38,
            borderWidth: 7,
            borderColor: summary.rate === null ? colors.muted : colors.success,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <AppText variant="heading">
            {summary.rate === null ? "–" : formatPercent(summary.rate)}
          </AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="heading">Attendance</AppText>
          <AppText tone="muted">
            {summary.total === 0
              ? "Your classes will show here once attendance is recorded."
              : `${summary.present + summary.partial} of ${summary.total - summary.excused} classes attended${
                  summary.partial > 0 ? ` (${summary.partial} partly)` : ""
                }`}
          </AppText>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
      </View>
      {recent.length > 0 ? (
        <View style={{ gap: spacing.sm }}>
          <AppText variant="caption" tone="muted" style={{ fontWeight: "700" }}>
            Last {recent.length} classes
          </AppText>
          <View style={{ flexDirection: "row", gap: 6 }}>
            {recent.map((e) => {
              const attended = e.status === "present" || e.status === "partial";
              const excused = e.status === "excused";
              return (
                <View
                  key={e.id}
                  style={{
                    flex: 1,
                    maxWidth: 34,
                    height: 26,
                    borderRadius: 8,
                    backgroundColor: attended ? colors.success : "transparent",
                    opacity: e.status === "partial" ? 0.6 : 1,
                    borderWidth: attended ? 0 : 2,
                    borderColor: excused ? colors.border : colors.mutedForeground,
                    borderStyle: excused ? "dashed" : "solid",
                  }}
                />
              );
            })}
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.md }}>
            {(
              [
                ["Present", colors.success, false],
                ["Missed", colors.mutedForeground, true],
              ] as const
            ).map(([label, color, outline]) => (
              <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: outline ? "transparent" : color,
                    borderWidth: outline ? 2 : 0,
                    borderColor: color,
                  }}
                />
                <AppText variant="caption" tone="muted">
                  {label}
                </AppText>
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

/** The plan on the ink card: name, state and how much of the period is left. */
function MembershipCard({ membership: m }: { membership: Membership }) {
  const { colors, spacing, shape, ink } = useAppTheme();
  const current = m.current;
  const active = m.state === "active" || m.state === "grace";
  const start = current ? new Date(current.startsAt).getTime() : 0;
  const end = current ? new Date(current.endsAt).getTime() : 0;
  // The share of the period still to come, from the server's day count (never the phone's clock).
  const periodDays = current ? (end - start) / 86_400_000 : 0;
  const left = periodDays > 0 ? Math.min(1, Math.max(0, (m.daysLeft ?? 0) / periodDays)) : 0;
  const stateText =
    m.state === "active"
      ? "Active"
      : m.state === "grace"
        ? "Grace period"
        : m.state === "expired"
          ? "Expired"
          : "No plan";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${current?.name ?? "Membership"}, ${stateText}. Open membership and receipts`}
      onPress={() => router.push("/membership")}
      testID="open-membership"
      style={({ pressed }) => ({
        backgroundColor: ink.bg,
        borderRadius: shape.card,
        padding: spacing.lg,
        gap: spacing.sm,
        opacity: pressed ? 0.9 : 1,
      })}
    >
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.sm }}>
        <AppText variant="heading" style={{ color: ink.fg, flex: 1 }} numberOfLines={1}>
          {current?.name ?? "Membership"}
        </AppText>
        <AppText
          variant="caption"
          style={{ color: active ? ink.brand : ink.muted, fontWeight: "700" }}
        >
          {stateText}
        </AppText>
      </View>
      {current && active ? (
        <>
          <View
            accessible={false}
            style={{ height: 8, borderRadius: 4, backgroundColor: ink.raised, overflow: "hidden" }}
          >
            <View
              style={{
                width: `${Math.round(left * 100)}%`,
                height: 8,
                backgroundColor: colors.primary,
              }}
            />
          </View>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <AppText variant="caption" style={{ color: ink.muted }}>
              {m.daysLeft === 1 ? "1 day left" : `${m.daysLeft ?? 0} days left`}
            </AppText>
            <AppText variant="caption" style={{ color: ink.muted }}>
              Until {formatDate(current.endsAt)}
            </AppText>
          </View>
        </>
      ) : (
        <AppText variant="caption" style={{ color: ink.muted }}>
          {m.state === "none"
            ? "Choose a plan to join live classes with your batch."
            : "Renew to keep your place in your batch."}
        </AppText>
      )}
    </Pressable>
  );
}

/** "You": a cover, the caller's practice and plan, then settings rows. All data comes from the API. */
export function ProfileView() {
  const { colors, spacing } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { signOut } = useAuth();
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const { data, error, reload } = useApiQuery(
    useCallback(async () => {
      const me = await api.me.get();
      const student = me.user.role === "student";
      const [attendance, membership] = await Promise.all([
        student ? api.me.attendance({ limit: 10 }).catch(() => null) : Promise.resolve(null),
        student ? api.billing.membership().catch(() => null) : Promise.resolve(null),
      ]);
      return { me, attendance, membership };
    }, []),
  );
  // Coming back from the edit screen shows the saved values.
  useOnRefocus(reload);

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading profile" rows={2} />;
  const { me, attendance, membership } = data;
  const student = me.user.role === "student";
  const cover = Math.min(Math.round(width * 0.56), 260) + insets.top;
  const subtitle = [
    me.student ? LEVEL_LABEL[me.student.experienceLevel] : ROLE_LABEL[me.user.role],
    me.user.email,
  ].join(" · ");

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: spacing.xl }}
    >
      <Image
        source={COVER_ART}
        accessible={false}
        resizeMode="cover"
        style={{ width: "100%", height: cover }}
      />
      <View style={{ paddingHorizontal: spacing.lg, gap: spacing.lg }}>
        <View
          style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.md, marginTop: -30 }}
        >
          <Avatar
            name={me.user.name}
            size={76}
            background={colors.primary}
            color={colors.primaryForeground}
            ring={colors.background}
          />
          <View style={{ flex: 1, gap: 2 }}>
            <AppText variant="title" numberOfLines={1}>
              {me.user.name}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {subtitle}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Edit profile"
            onPress={() => router.push("/profile-edit")}
            hitSlop={10}
            testID="profile-edit"
            style={({ pressed }) => ({
              width: 44,
              height: 44,
              marginBottom: 4,
              borderRadius: 22,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: pressed ? colors.muted : colors.card,
            })}
          >
            <Ionicons name="create-outline" size={20} color={colors.foreground} />
          </Pressable>
        </View>

        {attendance ? <PracticeCard attendance={attendance} /> : null}
        {membership ? <MembershipCard membership={membership} /> : null}

        <ListGroup title="Your practice">
          {student ? (
            <ListRow
              icon="receipt-outline"
              label="Membership and receipts"
              onPress={() => router.push("/membership")}
            />
          ) : null}
          {student ? (
            <ListRow
              icon="stats-chart-outline"
              label="Attendance history"
              onPress={() => router.push("/attendance")}
            />
          ) : null}
          <ListRow
            icon="people-outline"
            label="My batches"
            onPress={() => router.push("/batches")}
          />
          <ListRow
            icon="notifications-outline"
            label="Notifications"
            onPress={() => router.push("/notifications")}
          />
        </ListGroup>

        <ListGroup title="Details">
          <ListRow icon="call-outline" label="Phone" value={me.profile.phone || "Not set"} />
          <ListRow icon="location-outline" label="City" value={me.profile.city || "Not set"} />
          <ListRow icon="globe-outline" label="Time zone" value={me.profile.timeZone} />
          {me.student ? (
            <ListRow
              icon="body-outline"
              label="Experience"
              value={LEVEL_LABEL[me.student.experienceLevel]}
            />
          ) : null}
          {me.student?.goals.length ? (
            <ListRow icon="flag-outline" label="Goals" value={me.student.goals.join(", ")} />
          ) : null}
        </ListGroup>

        <ListGroup title="App">
          <ListRow
            icon="settings-outline"
            label="Camera and notification access"
            onPress={() => void Linking.openSettings()}
          />
          <ListRow
            icon="log-out-outline"
            label="Sign out"
            destructive
            onPress={() => setConfirmSignOut(true)}
            testID="sign-out"
          />
        </ListGroup>

        <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
          Version {Constants.expoConfig?.version ?? "unknown"}
        </AppText>
      </View>

      <ActionSheet
        visible={confirmSignOut}
        onClose={() => setConfirmSignOut(false)}
        title="Sign out?"
        description="You'll need your email and password to sign in again."
        actions={[
          {
            label: "Sign out",
            icon: "log-out-outline",
            destructive: true,
            onPress: () => void signOut(),
            testID: "sign-out-confirm",
          },
        ]}
      />
    </ScrollView>
  );
}
