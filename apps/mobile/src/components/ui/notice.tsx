import { View } from "react-native";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

export type NoticeTone = "info" | "success" | "danger";

/** An inline message (form errors, confirmations). Errors are announced as alerts. */
export function Notice({
  title,
  description,
  tone = "info",
  testID,
}: {
  title: string;
  description?: string;
  tone?: NoticeTone;
  testID?: string;
}) {
  const { colors, radius, spacing } = useAppTheme();
  const accent = { info: colors.info, success: colors.success, danger: colors.destructive }[tone];
  return (
    <View
      testID={testID}
      accessibilityRole={tone === "danger" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
      style={{
        gap: spacing.xs,
        padding: spacing.md,
        borderRadius: radius,
        borderLeftWidth: 4,
        borderLeftColor: accent,
        backgroundColor: colors.muted,
      }}
    >
      <AppText variant="bodyStrong" tone={tone === "danger" ? "danger" : "default"}>
        {title}
      </AppText>
      {description ? <AppText tone="muted">{description}</AppText> : null}
    </View>
  );
}
