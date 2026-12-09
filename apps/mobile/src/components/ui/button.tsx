import type { ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type PressableProps,
} from "react-native";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

export type ButtonVariant =
  "primary" | "secondary" | "outline" | "ghost" | "destructive" | "inverse" | "contrast";
export type ButtonSize = "sm" | "md" | "lg";

export interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  fullWidth?: boolean;
}

const HEIGHT: Record<ButtonSize, number> = { sm: 40, md: 50, lg: 56 };

/**
 * Primary action control. Minimum 40pt touch target; announces disabled and busy states.
 * Presses give a light haptic tap and shrink slightly, like native buttons.
 */
export function Button({
  label,
  variant = "primary",
  size = "md",
  loading = false,
  disabled,
  icon,
  fullWidth,
  onPress,
  ...props
}: ButtonProps) {
  const { colors, shape } = useAppTheme();
  const inactive = disabled || loading;

  const palette: Record<
    ButtonVariant,
    { bg: string; pressed: string; fg: string; border?: string }
  > = {
    primary: { bg: colors.primary, pressed: colors.secondary, fg: colors.primaryForeground },
    secondary: { bg: colors.accent, pressed: colors.muted, fg: colors.accentForeground },
    outline: {
      bg: "transparent",
      pressed: colors.muted,
      fg: colors.foreground,
      border: colors.border,
    },
    ghost: { bg: "transparent", pressed: colors.muted, fg: colors.primaryStrong },
    destructive: {
      bg: colors.destructive,
      pressed: colors.destructive,
      fg: colors.destructiveForeground,
    },
    // On a brand-coloured surface (welcome hero, next-class card).
    inverse: { bg: colors.card, pressed: colors.muted, fg: colors.foreground },
    // Ink on paper: the strongest neutral action (welcome "Get started").
    contrast: { bg: colors.foreground, pressed: colors.foreground, fg: colors.background },
  };
  const tone = palette[variant];

  function press(event: GestureResponderEvent) {
    if (variant !== "ghost") haptics.tap();
    onPress?.(event);
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!inactive, busy: loading }}
      disabled={inactive}
      hitSlop={size === "sm" ? 4 : 0}
      onPress={press}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: HEIGHT[size],
          paddingHorizontal: size === "sm" ? 16 : 22,
          borderRadius: size === "sm" ? shape.pill : shape.control,
          backgroundColor: pressed ? tone.pressed : tone.bg,
          borderColor: tone.border ?? "transparent",
          borderWidth: tone.border ? 1.5 : 0,
          opacity: inactive ? 0.55 : 1,
          alignSelf: fullWidth ? "stretch" : "auto",
          transform: [{ scale: pressed ? 0.98 : 1 }],
        },
      ]}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color={tone.fg} />
      ) : (
        <View style={styles.content}>
          {icon}
          <AppText
            variant="label"
            style={{ color: tone.fg, fontSize: size === "lg" ? 17 : size === "sm" ? 14 : 16 }}
          >
            {label}
          </AppText>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: "center", justifyContent: "center" },
  content: { flexDirection: "row", alignItems: "center", gap: 8 },
});
