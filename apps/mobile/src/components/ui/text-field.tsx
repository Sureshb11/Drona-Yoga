import Ionicons from "@expo/vector-icons/Ionicons";
import { type ComponentProps, useId, useState } from "react";
import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

export interface TextFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string;
  /** Leading icon, such as "mail-outline". */
  icon?: ComponentProps<typeof Ionicons>["name"];
}

/**
 * Labelled text input with hint and validation error, both exposed to screen readers.
 * Password fields get a show/hide button, as on native sign-in screens.
 */
export function TextField({
  label,
  hint,
  error,
  icon,
  onFocus,
  onBlur,
  secureTextEntry,
  style,
  ...props
}: TextFieldProps) {
  const { colors, shape, spacing } = useAppTheme();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const id = useId();
  const borderColor = error ? colors.destructive : focused ? colors.ring : colors.input;
  const iconColor = error
    ? colors.destructive
    : focused
      ? colors.primaryStrong
      : colors.mutedForeground;

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label" nativeID={`${id}-label`} style={{ fontSize: 14 }}>
        {label}
      </AppText>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          minHeight: 54,
          borderWidth: focused || error ? 2 : 1,
          borderColor,
          borderRadius: shape.control,
          backgroundColor: colors.card,
          paddingHorizontal: focused || error ? spacing.md - 1 : spacing.md,
          gap: spacing.sm,
        }}
      >
        {icon ? <Ionicons name={icon} size={20} color={iconColor} /> : null}
        <TextInput
          accessibilityLabel={label}
          accessibilityLabelledBy={`${id}-label`}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.mutedForeground}
          selectionColor={colors.primaryStrong}
          secureTextEntry={secureTextEntry && !revealed}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            { flex: 1, minHeight: 50, color: colors.foreground, fontSize: 16, paddingVertical: 0 },
            style,
          ]}
          {...props}
        />
        {secureTextEntry ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? "Hide password" : "Show password"}
            hitSlop={12}
            onPress={() => setRevealed((r) => !r)}
          >
            <Ionicons
              name={revealed ? "eye-off-outline" : "eye-outline"}
              size={22}
              color={colors.mutedForeground}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText
          variant="caption"
          tone="danger"
          accessibilityLiveRegion="polite"
          accessibilityRole="alert"
        >
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}
