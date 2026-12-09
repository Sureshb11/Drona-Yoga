import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

/**
 * A bottom sheet: slides up over a dimmed screen and closes on a tap outside, the back button
 * or a swipe-free "Cancel". Native apps use these for small choices instead of new pages.
 */
export function Sheet({
  visible,
  onClose,
  title,
  description,
  children,
  testID,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  children: ReactNode;
  testID?: string;
}) {
  const { colors, shape, spacing } = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      testID={testID}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          style={{ position: "absolute", inset: 0, backgroundColor: "rgba(0,0,0,0.4)" }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: colors.card,
            borderTopLeftRadius: shape.sheet,
            borderTopRightRadius: shape.sheet,
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.sm,
            paddingBottom: Math.max(insets.bottom, spacing.lg) + spacing.sm,
            gap: spacing.md,
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 40,
              height: 5,
              borderRadius: 3,
              backgroundColor: colors.border,
              marginBottom: spacing.xs,
            }}
          />
          {title ? (
            <View style={{ gap: spacing.xs }}>
              <AppText variant="heading">{title}</AppText>
              {description ? <AppText tone="muted">{description}</AppText> : null}
            </View>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

export interface SheetAction {
  label: string;
  icon?: ComponentProps<typeof Ionicons>["name"];
  destructive?: boolean;
  onPress: () => void;
  testID?: string;
}

/** A sheet of actions (the native "action sheet"): one row per choice, then Cancel. */
export function ActionSheet({
  visible,
  onClose,
  title,
  description,
  actions,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  description?: string;
  actions: SheetAction[];
}) {
  const { colors, shape, spacing } = useAppTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title={title} description={description}>
      <View style={{ gap: spacing.xs }}>
        {actions.map((action) => {
          const fg = action.destructive ? colors.destructive : colors.foreground;
          return (
            <Pressable
              key={action.label}
              accessibilityRole="button"
              testID={action.testID}
              onPress={() => {
                haptics.tap();
                onClose();
                action.onPress();
              }}
              style={({ pressed }) => ({
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                minHeight: 52,
                paddingHorizontal: spacing.md,
                borderRadius: shape.control,
                backgroundColor: pressed ? colors.muted : "transparent",
              })}
            >
              {action.icon ? <Ionicons name={action.icon} size={22} color={fg} /> : null}
              <AppText variant="bodyStrong" style={{ color: fg }}>
                {action.label}
              </AppText>
            </Pressable>
          );
        })}
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          style={({ pressed }) => ({
            alignItems: "center",
            justifyContent: "center",
            minHeight: 52,
            marginTop: spacing.sm,
            borderRadius: shape.control,
            backgroundColor: pressed ? colors.border : colors.muted,
          })}
        >
          <AppText variant="bodyStrong">Cancel</AppText>
        </Pressable>
      </View>
    </Sheet>
  );
}
