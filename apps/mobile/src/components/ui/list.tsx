import Ionicons from "@expo/vector-icons/Ionicons";
import { Children, type ComponentProps, Fragment, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

/** A titled group of rows on one rounded surface, like a phone's Settings screen. */
export function ListGroup({ title, children }: { title?: string; children: ReactNode }) {
  const { colors, shape, spacing, elevation, scheme } = useAppTheme();
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={{ gap: spacing.sm }}>
      {title ? (
        <AppText variant="eyebrow" tone="muted" style={{ marginLeft: spacing.xs }}>
          {title}
        </AppText>
      ) : null}
      <View
        style={[
          {
            backgroundColor: colors.card,
            borderRadius: shape.card,
            overflow: "hidden",
            ...(scheme === "dark"
              ? { borderColor: colors.border, borderWidth: StyleSheet.hairlineWidth * 2 }
              : {}),
          },
          elevation(1),
        ]}
      >
        {rows.map((row, i) => (
          <Fragment key={i}>
            {i > 0 ? (
              <View
                style={{
                  height: StyleSheet.hairlineWidth * 2,
                  backgroundColor: colors.border,
                  marginLeft: 64,
                }}
              />
            ) : null}
            {row}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

/**
 * One row: a leading icon, a label, an optional value on the right and a chevron when it
 * opens something. Without `onPress` it is a plain read-only row.
 */
export function ListRow({
  icon,
  label,
  value,
  onPress,
  destructive = false,
  testID,
}: {
  icon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  value?: string | null;
  onPress?: () => void;
  destructive?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useAppTheme();
  const fg = destructive ? colors.destructive : colors.foreground;
  const content = (pressed: boolean) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.md,
        minHeight: 56,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        backgroundColor: pressed ? colors.muted : "transparent",
      }}
    >
      <View
        style={{
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: destructive ? colors.muted : colors.accent,
        }}
      >
        <Ionicons
          name={icon}
          size={18}
          color={destructive ? colors.destructive : colors.primaryStrong}
        />
      </View>
      <AppText variant="bodyStrong" style={{ flex: 1, color: fg }}>
        {label}
      </AppText>
      {value ? (
        <AppText tone="muted" numberOfLines={1} style={{ maxWidth: "50%", textAlign: "right" }}>
          {value}
        </AppText>
      ) : null}
      {onPress && !destructive ? (
        <Ionicons name="chevron-forward" size={18} color={colors.mutedForeground} />
      ) : null}
    </View>
  );
  if (!onPress)
    return (
      <View accessible accessibilityLabel={value ? `${label}, ${value}` : label} testID={testID}>
        {content(false)}
      </View>
    );
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={value ? `${label}, ${value}` : label}
      onPress={onPress}
      testID={testID}
    >
      {({ pressed }) => content(pressed)}
    </Pressable>
  );
}
