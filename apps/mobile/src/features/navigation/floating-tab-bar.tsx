import type { BottomTabBarProps } from "expo-router/tabs";
import { Pressable, StyleSheet, View } from "react-native";
import { AppText } from "@/components/ui";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";

/**
 * The main tab bar: a rounded ink pill that floats above the bottom edge. It sits in the layout
 * (not over the screens), so scrolling content never hides behind it.
 */
export function FloatingTabBar({
  state,
  descriptors,
  emitter,
  navigateToTab,
  insets,
}: BottomTabBarProps) {
  const { colors, ink, shape, spacing, elevation } = useAppTheme();
  const routes = state.routes.filter((route) => {
    const style = StyleSheet.flatten(descriptors[route.key]?.options.tabBarItemStyle);
    return style?.display !== "none";
  });

  return (
    <View
      style={{
        backgroundColor: colors.background,
        paddingHorizontal: spacing.lg,
        paddingTop: spacing.xs,
        paddingBottom: Math.max(insets.bottom, spacing.md),
      }}
    >
      <View
        accessibilityRole="tablist"
        style={[
          {
            flexDirection: "row",
            height: 66,
            borderRadius: shape.card + 4,
            backgroundColor: ink.bg,
            paddingHorizontal: spacing.xs,
          },
          elevation(2),
        ]}
      >
        {routes.map((route) => {
          const focused = state.routes[state.index]?.key === route.key;
          const options = descriptors[route.key]?.options;
          const label = typeof options?.title === "string" ? options.title : route.name;
          const color = focused ? ink.brand : ink.muted;
          const onPress = () => {
            haptics.select();
            const event = emitter.emit({
              type: "tabPress",
              target: route.key,
              canPreventDefault: true,
            });
            if (!focused && !event.defaultPrevented) navigateToTab(route.key);
          };
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={options?.tabBarAccessibilityLabel ?? label}
              testID={options?.tabBarButtonTestID}
              onPress={onPress}
              onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
              style={({ pressed }) => ({
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              {options?.tabBarIcon?.({ focused, color, size: 23 })}
              <AppText
                style={{ color, fontSize: 11, lineHeight: 14, fontWeight: focused ? "700" : "600" }}
              >
                {label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
