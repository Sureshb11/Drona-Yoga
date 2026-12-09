import { useEffect, useState } from "react";
import { Animated, Easing, Image, View } from "react-native";
import { AppText } from "@/components/ui";
import { useReduceMotion } from "@/lib/motion";
import { brand, useAppTheme } from "@/lib/theme";

/** A logo the phone can draw: an absolute https raster image (the web's SVG paths don't apply). */
function logoUri(): string | null {
  const logo = brand.logo;
  return /^https:\/\/.+\.(png|jpe?g|webp)(\?.*)?$/i.test(logo) ? logo : null;
}

/**
 * The brand mark: the logo when one is configured, otherwise the brand's first letter in a
 * brand-coloured circle. With `breathing`, soft rings slowly expand and settle around it, like
 * a breath (and stay still when the user reduces motion).
 */
export function BrandMark({
  size = 96,
  breathing = false,
}: {
  size?: number;
  breathing?: boolean;
}) {
  const { colors } = useAppTheme();
  const reduce = useReduceMotion();
  const [breath] = useState(() => new Animated.Value(0));
  const uri = logoUri();

  useEffect(() => {
    if (!breathing || reduce) return;
    const ease = Easing.inOut(Easing.sin);
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, {
          toValue: 1,
          duration: 4000,
          easing: ease,
          useNativeDriver: true,
        }),
        Animated.timing(breath, {
          toValue: 0,
          duration: 4000,
          easing: ease,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [breath, breathing, reduce]);

  const rings = breathing ? [2.3, 1.85, 1.4] : [];
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={{
        width: size * (breathing ? 2.3 : 1),
        height: size * (breathing ? 2.3 : 1),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {rings.map((scale, i) => (
        <Animated.View
          key={scale}
          style={{
            position: "absolute",
            width: size * scale,
            height: size * scale,
            borderRadius: (size * scale) / 2,
            backgroundColor: colors.primary,
            opacity: 0.08 + i * 0.06,
            transform: [
              {
                scale: breath.interpolate({
                  inputRange: [0, 1],
                  outputRange: [0.9 + i * 0.03, 1.04],
                }),
              },
            ],
          }}
        />
      ))}
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: colors.primary,
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
        }}
      >
        {uri ? (
          <Image source={{ uri }} style={{ width: size, height: size }} resizeMode="cover" />
        ) : (
          <AppText
            style={{
              color: colors.primaryForeground,
              fontSize: size * 0.45,
              lineHeight: size * 0.55,
              fontWeight: "800",
            }}
          >
            {brand.name.trim().charAt(0).toUpperCase()}
          </AppText>
        )}
      </View>
    </View>
  );
}
