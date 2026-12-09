import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, View } from "react-native";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

/** A labelled checkbox with a full-row touch target. */
export function Checkbox({
  label,
  checked,
  onChange,
  error,
  testID,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
  testID?: string;
}) {
  const { colors, spacing } = useAppTheme();
  return (
    <View style={{ gap: spacing.xs }}>
      <Pressable
        testID={testID}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={label}
        accessibilityHint={error}
        onPress={() => onChange(!checked)}
        style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, minHeight: 44 }}
      >
        <Ionicons
          name={checked ? "checkbox" : "square-outline"}
          size={24}
          color={checked ? colors.primaryStrong : colors.mutedForeground}
        />
        <AppText style={{ flex: 1 }}>{label}</AppText>
      </Pressable>
      {error ? (
        <AppText variant="caption" tone="danger">
          {error}
        </AppText>
      ) : null}
    </View>
  );
}
