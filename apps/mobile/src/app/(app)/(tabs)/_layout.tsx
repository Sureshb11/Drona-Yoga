import Ionicons from "@expo/vector-icons/Ionicons";
import { Tabs } from "expo-router";
import type { ComponentProps } from "react";
import type { ColorValue } from "react-native";
import { canOpenManage, usePermissions } from "@/features/manage/access";
import { FloatingTabBar } from "@/features/navigation/floating-tab-bar";
import { useAppTheme } from "@/lib/theme";

type IconName = ComponentProps<typeof Ionicons>["name"];

function icon(name: IconName, focusedName: IconName) {
  function TabIcon({
    color,
    size,
    focused,
  }: {
    color: ColorValue;
    size: number;
    focused: boolean;
  }) {
    return (
      <Ionicons
        name={focused ? focusedName : name}
        color={typeof color === "string" ? color : undefined}
        size={size}
      />
    );
  }
  return TabIcon;
}

/**
 * Main navigation: four tabs in a floating bar, plus "Manage" for accounts the server lets run
 * the studio (D-61). Membership lives under "You" (D-60). The server checks every request.
 */
export default function TabsLayout() {
  const { colors } = useAppTheme();
  const manage = canOpenManage(usePermissions());
  return (
    <Tabs
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        // Large, left-aligned titles with no bar line: the native top app bar.
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.foreground,
        headerShadowVisible: false,
        headerTitleAlign: "left",
        headerTitleStyle: { fontSize: 26, fontWeight: "800", letterSpacing: -0.4 },
        sceneStyle: { backgroundColor: colors.background },
      }}
    >
      <Tabs.Screen
        name="home"
        // Home draws its own greeting header.
        options={{ title: "Home", headerShown: false, tabBarIcon: icon("home-outline", "home") }}
      />
      <Tabs.Screen
        name="classes"
        options={{ title: "Classes", tabBarIcon: icon("calendar-outline", "calendar") }}
      />
      <Tabs.Screen
        name="groups"
        options={{ title: "Groups", tabBarIcon: icon("chatbubbles-outline", "chatbubbles") }}
      />
      <Tabs.Screen
        name="manage"
        options={{
          title: "Manage",
          tabBarIcon: icon("briefcase-outline", "briefcase"),
          tabBarButtonTestID: "tab-manage",
          // Hidden for students and teachers (the tab bar skips display: none).
          tabBarItemStyle: manage ? undefined : { display: "none" },
        }}
      />
      <Tabs.Screen
        name="profile"
        // "You" draws its own cover header.
        options={{
          title: "You",
          headerShown: false,
          tabBarIcon: icon("person-circle-outline", "person-circle"),
          tabBarButtonTestID: "tab-you",
        }}
      />
    </Tabs>
  );
}
