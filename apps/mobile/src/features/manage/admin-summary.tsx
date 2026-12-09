import Ionicons from "@expo/vector-icons/Ionicons";
import type { Href } from "expo-router";
import { router } from "expo-router";
import type { ComponentProps } from "react";
import { useCallback } from "react";
import { Pressable, View } from "react-native";
import { AppText, Card } from "@/components/ui";
import { api } from "@/lib/api";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { usePermissions } from "./access";

type IconName = ComponentProps<typeof Ionicons>["name"];

function QuickAction({
  icon,
  label,
  href,
  testID,
}: {
  icon: IconName;
  label: string;
  href: Href;
  testID: string;
}) {
  const { colors, spacing, shape } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => router.push(href)}
      testID={testID}
      style={({ pressed }) => ({
        flex: 1,
        alignItems: "center",
        gap: spacing.xs,
        paddingVertical: spacing.md,
        borderRadius: shape.control,
        backgroundColor: pressed ? colors.muted : colors.background,
      })}
    >
      <Ionicons name={icon} size={22} color={colors.primaryStrong} />
      <AppText variant="caption" style={{ textAlign: "center" }}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * Home's studio card for admins: members now, memberships ending soon and the three things an
 * admin does most. Hidden for anyone without the permissions (the server checks them too).
 */
export function AdminSummary() {
  const { spacing } = useAppTheme();
  const permissions = usePermissions();
  const canReport = permissions.has("reports.read");
  const { data } = useApiQuery(
    useCallback(
      () => (canReport ? api.adminBilling.report().catch(() => null) : Promise.resolve(null)),
      [canReport],
    ),
  );
  const actions: { icon: IconName; label: string; href: Href; testID: string; ok: boolean }[] = [
    {
      icon: "person-add-outline",
      label: "Invite teacher",
      href: "/manage/people/invite",
      testID: "home-invite",
      ok: permissions.has("users.manage"),
    },
    {
      icon: "albums-outline",
      label: "New batch",
      href: "/manage/batches/new",
      testID: "home-new-batch",
      ok: permissions.has("batches.manage"),
    },
    {
      icon: "ribbon-outline",
      label: "Give membership",
      href: "/manage/memberships/grant",
      testID: "home-grant",
      ok: permissions.has("subscriptions.manage"),
    },
  ];
  const shown = actions.filter((a) => a.ok);
  if (!canReport && shown.length === 0) return null;
  return (
    <Card style={{ gap: spacing.md }} testID="home-admin">
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: spacing.sm }}>
        <AppText variant="heading" style={{ flex: 1 }}>
          Your studio
        </AppText>
        <Pressable accessibilityRole="link" onPress={() => router.push("/manage")}>
          <AppText variant="caption" tone="brand" style={{ fontWeight: "700" }}>
            Manage
          </AppText>
        </Pressable>
      </View>
      {data ? (
        <View style={{ flexDirection: "row", gap: spacing.lg }}>
          <View style={{ flex: 1 }}>
            <AppText variant="title" testID="home-admin-active">
              {data.members.active}
            </AppText>
            <AppText variant="caption" tone="muted">
              Active members
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title">{data.members.expiringIn7Days}</AppText>
            <AppText variant="caption" tone="muted">
              Ending in 7 days
            </AppText>
          </View>
          <View style={{ flex: 1 }}>
            <AppText variant="title">{data.members.inGrace}</AppText>
            <AppText variant="caption" tone="muted">
              In grace
            </AppText>
          </View>
        </View>
      ) : null}
      {shown.length ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {shown.map((a) => (
            <QuickAction
              key={a.testID}
              icon={a.icon}
              label={a.label}
              href={a.href}
              testID={a.testID}
            />
          ))}
        </View>
      ) : null}
    </Card>
  );
}
