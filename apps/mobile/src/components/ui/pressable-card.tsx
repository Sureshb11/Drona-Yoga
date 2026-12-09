import type { ReactNode } from "react";
import { Pressable, StyleSheet, type PressableProps } from "react-native";
import { useAppTheme } from "@/lib/theme";

/** A tappable card for list rows. Dims and shrinks a touch while pressed. */
export function PressableCard({
  children,
  ...props
}: Omit<PressableProps, "style" | "children"> & { children: ReactNode }) {
  const { colors, shape, spacing, elevation, scheme } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      style={({ pressed }) => [
        {
          gap: spacing.xs,
          padding: spacing.lg,
          borderRadius: shape.card,
          backgroundColor: pressed ? colors.muted : colors.card,
          transform: [{ scale: pressed ? 0.985 : 1 }],
          ...(scheme === "dark"
            ? { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth * 2 }
            : {}),
        },
        elevation(1),
      ]}
    >
      {children}
    </Pressable>
  );
}
