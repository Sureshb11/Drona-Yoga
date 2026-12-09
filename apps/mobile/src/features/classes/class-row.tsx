import Ionicons from "@expo/vector-icons/Ionicons";
import type { ClassListItem } from "@repo/contracts";
import { router } from "expo-router";
import { View } from "react-native";
import { AppText, PressableCard, StatusBadge } from "@/components/ui";
import { formatDay, formatTimeRange } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { MODE_LABEL } from "./mode";

/** "6:30" and "AM" separately, in the device's locale (some locales have no AM/PM). */
function timeParts(iso: string): { clock: string; meridiem: string | undefined } {
  const parts = new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  return {
    clock: parts
      .filter((p) => p.type !== "dayPeriod")
      .map((p) => p.value)
      .join("")
      .trim(),
    meridiem: parts.find((p) => p.type === "dayPeriod")?.value,
  };
}

/**
 * One class in a list, like a calendar entry: the start time in a tile, the title and who
 * teaches it. A badge appears only when the status matters (live, cancelled, finished).
 */
export function ClassRow({ item, showDay = false }: { item: ClassListItem; showDay?: boolean }) {
  const { colors, spacing, shape } = useAppTheme();
  const live = item.status === "live";
  const when = `${showDay ? `${formatDay(item.startsAt)} · ` : ""}${formatTimeRange(item.startsAt, item.endsAt)}`;
  const { clock, meridiem } = timeParts(item.startsAt);
  const details = [
    item.batch.name === item.title ? null : item.batch.name,
    MODE_LABEL[item.mode],
    item.instructor?.name,
    item.role === "host" ? "You teach" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <PressableCard
      testID={`class-${item.id}`}
      accessibilityLabel={`${item.title}, ${item.batch.name}, ${when}, ${item.status}`}
      onPress={() => router.push({ pathname: "/classes/[classId]", params: { classId: item.id } })}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md }}>
        <View
          style={{
            width: 64,
            height: 56,
            borderRadius: shape.control,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: live ? colors.destructive : colors.accent,
          }}
        >
          <AppText
            variant="bodyStrong"
            style={{ color: live ? colors.destructiveForeground : colors.primaryStrong }}
          >
            {clock}
          </AppText>
          {meridiem ? (
            <AppText
              variant="caption"
              style={{
                color: live ? colors.destructiveForeground : colors.primaryStrong,
                fontWeight: "700",
              }}
            >
              {meridiem.toUpperCase()}
            </AppText>
          ) : null}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText variant="bodyStrong" numberOfLines={1}>
            {item.title}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {showDay ? `${formatDay(item.startsAt)} · ` : ""}
            {details}
          </AppText>
          {item.status !== "scheduled" ? (
            <View style={{ marginTop: spacing.xs }}>
              <StatusBadge status={item.status} />
            </View>
          ) : null}
        </View>
        <Ionicons name="chevron-forward" size={20} color={colors.mutedForeground} />
      </View>
    </PressableCard>
  );
}
