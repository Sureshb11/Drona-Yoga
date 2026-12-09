import { View } from "react-native";
import { initials } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { AppText } from "./text";

/** A round initials avatar. Defaults to the brand tint; pass colours for other surfaces. */
export function Avatar({
  name,
  size = 40,
  background,
  color,
  ring,
}: {
  name: string;
  size?: number;
  background?: string;
  color?: string;
  /** Optional ring colour (3 px), e.g. the brand colour on a photo. */
  ring?: string;
}) {
  const { colors } = useAppTheme();
  return (
    <View
      accessible={false}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: background ?? colors.accent,
        borderWidth: ring ? 3 : 0,
        borderColor: ring,
      }}
    >
      <AppText
        style={{
          color: color ?? colors.accentForeground,
          fontSize: Math.round(size * 0.36),
          lineHeight: Math.round(size * 0.44),
          fontWeight: "800",
        }}
      >
        {initials(name)}
      </AppText>
    </View>
  );
}
