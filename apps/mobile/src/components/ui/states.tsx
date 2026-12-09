import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps, ReactNode } from "react";
import { View } from "react-native";
import { useAppTheme } from "@/lib/theme";
import { Button } from "./button";
import { Skeleton, SkeletonCard } from "./skeleton";
import { AppText } from "./text";

function StateFrame({ children }: { children: ReactNode }) {
  const { spacing } = useAppTheme();
  return (
    <View
      style={{
        alignItems: "center",
        justifyContent: "center",
        gap: spacing.md,
        padding: spacing.xl,
      }}
    >
      {children}
    </View>
  );
}

/** A large soft icon in a circle, the way native empty and error screens open. */
function StateIcon({ name }: { name: ComponentProps<typeof Ionicons>["name"] }) {
  const { colors } = useAppTheme();
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 72,
        height: 72,
        borderRadius: 36,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: colors.accent,
      }}
    >
      <Ionicons name={name} size={32} color={colors.primaryStrong} />
    </View>
  );
}

/**
 * Shown while data loads: the outline of the content to come (as native apps do) rather than a
 * spinner. The label is announced to screen readers.
 */
export function LoadingState({ label = "Loading", rows = 3 }: { label?: string; rows?: number }) {
  const { spacing } = useAppTheme();
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityLiveRegion="polite"
      style={{ gap: spacing.md, padding: spacing.lg }}
    >
      <Skeleton width="45%" height={24} />
      {Array.from({ length: rows }, (_, i) => (
        <SkeletonCard key={i} />
      ))}
    </View>
  );
}

/** Shown when a list or screen has nothing to display yet. */
export function EmptyState({
  title,
  description,
  action,
  icon = "leaf-outline",
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  icon?: ComponentProps<typeof Ionicons>["name"];
}) {
  return (
    <StateFrame>
      <StateIcon name={icon} />
      <AppText variant="heading" style={{ textAlign: "center" }}>
        {title}
      </AppText>
      {description ? (
        <AppText tone="muted" style={{ textAlign: "center" }}>
          {description}
        </AppText>
      ) : null}
      {action}
    </StateFrame>
  );
}

/** Shown when a request fails, with an optional retry. */
export function ErrorState({
  title = "Something went wrong",
  description,
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <StateFrame>
      <StateIcon name="cloud-offline-outline" />
      <AppText variant="heading" accessibilityRole="alert" style={{ textAlign: "center" }}>
        {title}
      </AppText>
      {description ? (
        <AppText tone="muted" style={{ textAlign: "center" }}>
          {description}
        </AppText>
      ) : null}
      {onRetry ? <Button label="Try again" variant="outline" onPress={onRetry} /> : null}
    </StateFrame>
  );
}
