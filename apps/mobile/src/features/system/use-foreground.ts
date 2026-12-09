import { useNavigation } from "expo-router";
import { useEffect, useEffectEvent } from "react";
import { AppState } from "react-native";

/** Runs `onForeground` when the app returns from the background (not on first mount). */
export function useOnForeground(onForeground: () => void) {
  const fire = useEffectEvent(onForeground);
  useEffect(() => {
    let previous: string | null | undefined = AppState.currentState;
    const sub = AppState.addEventListener("change", (next) => {
      if (previous && /inactive|background/.test(previous) && next === "active") fire();
      previous = next;
    });
    return () => sub.remove();
  }, []);
}

/** Runs `onRefocus` when the screen is shown again after another screen covered it. */
export function useOnRefocus(onRefocus: () => void) {
  const navigation = useNavigation();
  const fire = useEffectEvent(onRefocus);
  useEffect(() => {
    let left = false;
    const offBlur = navigation.addListener("blur", () => {
      left = true;
    });
    const offFocus = navigation.addListener("focus", () => {
      if (!left) return;
      left = false;
      fire();
    });
    return () => {
      offBlur();
      offFocus();
    };
  }, [navigation]);
}
