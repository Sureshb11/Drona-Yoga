import { HeaderHeightContext } from "expo-router/react-navigation";
import { type ReactNode, useContext } from "react";
import { KeyboardAvoidingView, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAppTheme } from "@/lib/theme";

/** Page container: safe areas, brand background and consistent padding. Scrolls by default. */
export function Screen({ children, scroll = true }: { children: ReactNode; scroll?: boolean }) {
  const { colors, spacing } = useAppTheme();
  const content = { padding: spacing.xl, gap: spacing.lg };
  // Read the context, not useHeaderHeight(): that throws on screens without a header.
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  return (
    <SafeAreaView
      edges={["bottom", "left", "right"]}
      style={{ flex: 1, backgroundColor: colors.background }}
    >
      {/* Padding on both platforms: Android draws edge-to-edge, so the window no longer resizes
          for the keyboard and fields near the bottom would sit behind it. */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
      >
        {scroll ? (
          <ScrollView
            contentContainerStyle={[{ flexGrow: 1 }, content]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
        ) : (
          <View style={[{ flex: 1 }, content]}>{children}</View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
