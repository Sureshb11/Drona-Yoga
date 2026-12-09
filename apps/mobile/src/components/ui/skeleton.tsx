import { useEffect, useState } from "react";
import { Animated, View, type DimensionValue } from "react-native";
import { useReduceMotion } from "@/lib/motion";
import { useAppTheme } from "@/lib/theme";

/** One grey placeholder block that gently pulses (still when the user asks for reduced motion). */
export function Skeleton({
  width = "100%",
  height = 16,
  radius = 8,
}: {
  width?: DimensionValue;
  height?: number;
  radius?: number;
}) {
  const { colors } = useAppTheme();
  const [opacity] = useState(() => new Animated.Value(0.55));

  const reduce = useReduceMotion();

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.55, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduce]);

  return (
    <Animated.View
      style={{ width, height, borderRadius: radius, backgroundColor: colors.muted, opacity }}
    />
  );
}

/** A card-shaped placeholder: the outline of a list row while its data loads. */
export function SkeletonCard({ lines = 2 }: { lines?: number }) {
  const { colors, shape, spacing } = useAppTheme();
  return (
    <View
      style={{
        gap: spacing.sm,
        padding: spacing.lg,
        borderRadius: shape.card,
        backgroundColor: colors.card,
      }}
    >
      <Skeleton width="60%" height={18} />
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={i === lines - 1 ? "40%" : "85%"} height={13} />
      ))}
    </View>
  );
}
