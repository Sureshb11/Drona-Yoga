import { Text, type TextProps, type TextStyle } from "react-native";
import { useAppTheme } from "@/lib/theme";

export type TextVariant =
  "display" | "title" | "heading" | "body" | "bodyStrong" | "caption" | "label" | "eyebrow";
export type TextTone = "default" | "muted" | "brand" | "danger" | "success" | "onPrimary";

// The phone's own typeface (Roboto, San Francisco) with weight and tight tracking for headings:
// this is what makes screens read as an app rather than a web page. A brand display font can
// replace it later through configuration.
const VARIANTS: Record<TextVariant, TextStyle> = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: "800", letterSpacing: -0.6 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: "700", letterSpacing: -0.4 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: "700", letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22 },
  bodyStrong: { fontSize: 16, lineHeight: 22, fontWeight: "600" },
  caption: { fontSize: 13, lineHeight: 18 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600" },
  eyebrow: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
  },
};

const HEADER_VARIANTS = new Set<TextVariant>(["display", "title", "heading"]);

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
}

/** Typography primitive: every screen renders text through this so type and colour stay consistent. */
export function AppText({ variant = "body", tone = "default", style, ...props }: AppTextProps) {
  const { colors } = useAppTheme();
  const color: Record<TextTone, string> = {
    default: colors.foreground,
    muted: colors.mutedForeground,
    brand: colors.primaryStrong,
    danger: colors.destructive,
    success: colors.success,
    onPrimary: colors.primaryForeground,
  };
  return (
    <Text
      accessibilityRole={HEADER_VARIANTS.has(variant) ? "header" : undefined}
      maxFontSizeMultiplier={1.6}
      style={[VARIANTS[variant], { color: color[tone] }, style]}
      {...props}
    />
  );
}
