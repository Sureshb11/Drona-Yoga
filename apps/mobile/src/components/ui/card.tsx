import { StyleSheet, View, type ViewProps } from "react-native";
import { useAppTheme } from "@/lib/theme";

/** Raised surface for grouped content: a soft shadow in light mode, a hairline in dark mode. */
export function Card({ style, ...props }: ViewProps) {
  const { colors, shape, spacing, elevation, scheme } = useAppTheme();
  return (
    <View
      style={[
        {
          backgroundColor: colors.card,
          borderRadius: shape.card,
          padding: spacing.lg,
          gap: spacing.md,
          ...(scheme === "dark"
            ? { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth * 2 }
            : {}),
        },
        elevation(1),
        style,
      ]}
      {...props}
    />
  );
}
