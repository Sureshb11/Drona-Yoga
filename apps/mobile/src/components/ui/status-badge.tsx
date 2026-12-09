import { View } from "react-native";
import { statusLabel, statusTone, type StatusTone } from "@repo/design-tokens";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

/** Status pill: colour plus a text label, never colour alone. Tones are shared with the web app. */
export function StatusBadge({ status }: { status: string }) {
  const { colors } = useAppTheme();
  const tone = statusTone(status);
  const palette: Record<StatusTone, { bg: string; fg: string }> = {
    success: { bg: colors.muted, fg: colors.success },
    warning: { bg: colors.muted, fg: colors.warning },
    danger: { bg: colors.muted, fg: colors.destructive },
    info: { bg: colors.muted, fg: colors.info },
    neutral: { bg: colors.muted, fg: colors.mutedForeground },
    live: { bg: colors.destructive, fg: colors.destructiveForeground },
  };
  const { bg, fg } = palette[tone];
  return (
    <View
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: bg,
        borderRadius: 999,
        paddingHorizontal: 10,
        paddingVertical: 3,
      }}
    >
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: fg }} />
      <AppText variant="caption" style={{ color: fg, fontWeight: "600" }}>
        {statusLabel(status)}
      </AppText>
    </View>
  );
}
