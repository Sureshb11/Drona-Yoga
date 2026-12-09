import { Image } from "react-native";
import { useAppTheme } from "@/lib/theme";

// Licensed artwork recoloured by scripts/recolor-illustrations.mjs: white on transparent, tinted
// with the brand colour here, so a rebrand needs no new image. The splash uses the same file,
// white on the brand colour (splash-meditation.png, app.config.ts).
const WELCOME_ART = require("../../../assets/illustrations/welcome-meditation.png") as number;

/** The seated meditation figure with its mandala, in the brand colour. Decorative. */
export function WelcomeArt({ size }: { size: number }) {
  const { colors } = useAppTheme();
  return (
    <Image
      source={WELCOME_ART}
      accessible={false}
      accessibilityIgnoresInvertColors
      resizeMode="contain"
      style={{ width: size, height: size, alignSelf: "center", tintColor: colors.primary }}
    />
  );
}
