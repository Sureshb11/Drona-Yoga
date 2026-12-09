import { View } from "react-native";
import { AppText, Button } from "@/components/ui";
import { useAppTheme } from "@/lib/theme";
import { useApiHealth } from "./use-api-health";

/** Lets anyone confirm the app can reach the platform API (welcome screen, "Trouble connecting?"). */
export function ApiHealthCard() {
  const { state, check } = useApiHealth();
  const { spacing } = useAppTheme();
  return (
    <View style={{ gap: spacing.md }}>
      <AppText tone="muted" accessibilityLiveRegion="polite">
        {state.status === "idle" && "Check that this device can reach the platform."}
        {state.status === "checking" && "Checking…"}
        {state.status === "healthy" && `Connected. Platform version ${state.version.slice(0, 12)}.`}
        {state.status === "failed" && `${state.error.title}. ${state.error.description}`}
      </AppText>
      <Button
        label={state.status === "failed" ? "Try again" : "Check connection"}
        variant="outline"
        loading={state.status === "checking"}
        onPress={check}
      />
    </View>
  );
}
