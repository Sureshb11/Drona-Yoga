import {
  buildTheme,
  ensureContrast,
  fontSizes,
  mix,
  resolveBrand,
  spacing,
} from "@repo/design-tokens";
import { Platform, useColorScheme, type ViewStyle } from "react-native";
import { env } from "@/env";

/** Same brand resolution and tokens as the web app, rendered as a JS theme. */
export const brand = resolveBrand({
  name: env.EXPO_PUBLIC_BRAND_NAME,
  logo: env.EXPO_PUBLIC_BRAND_LOGO,
  primaryColor: env.EXPO_PUBLIC_BRAND_PRIMARY_COLOR,
  secondaryColor: env.EXPO_PUBLIC_BRAND_SECONDARY_COLOR,
  accentColor: env.EXPO_PUBLIC_BRAND_ACCENT_COLOR,
  backgroundColor: env.EXPO_PUBLIC_BRAND_BACKGROUND_COLOR,
  textColor: env.EXPO_PUBLIC_BRAND_TEXT_COLOR,
  mutedTextColor: env.EXPO_PUBLIC_BRAND_MUTED_TEXT_COLOR,
  successColor: env.EXPO_PUBLIC_BRAND_SUCCESS_COLOR,
  dangerColor: env.EXPO_PUBLIC_BRAND_DANGER_COLOR,
  tagline: env.EXPO_PUBLIC_BRAND_TAGLINE,
  supportEmail: env.EXPO_PUBLIC_SUPPORT_EMAIL,
});

const theme = buildTheme(brand);

/** Corner radii for native surfaces: rounder than the web, the way phone apps look. */
export const shape = { control: 14, card: 20, sheet: 28, pill: 999 } as const;

/**
 * Soft elevation for raised surfaces. Light mode floats cards on a shadow; dark mode has no
 * visible shadows, so callers add a hairline border there instead.
 */
function elevation(level: 1 | 2, dark: boolean): ViewStyle {
  if (dark) return {};
  return Platform.select<ViewStyle>({
    android: { elevation: level === 1 ? 2 : 6 },
    default: {
      shadowColor: "#000",
      shadowOpacity: level === 1 ? 0.06 : 0.12,
      shadowRadius: level === 1 ? 8 : 18,
      shadowOffset: { width: 0, height: level === 1 ? 2 : 6 },
    },
  });
}

function ink(bg: string, fg: string, muted: string, raised: string, primary: string) {
  const surfaces = [bg, raised];
  return {
    bg,
    raised,
    fg: ensureContrast(fg, surfaces),
    muted: ensureContrast(muted, surfaces),
    /** The brand colour for text and icons on ink, adjusted to meet AA there. */
    brand: ensureContrast(primary, surfaces),
  };
}

/**
 * The dark "ink" surface used for the hero cards and the tab bar: the brand's text colour in light
 * mode, a raised card in dark mode. `fg` is text on it, `muted` secondary text, `raised` a chip,
 * `brand` brand-coloured text or icons. Every text role meets WCAG AA on `bg` and `raised`.
 */
export const inkSurface = {
  light: ink(
    theme.light.foreground,
    theme.light.background,
    mix(theme.light.foreground, theme.light.background, 0.72),
    mix(theme.light.foreground, theme.light.background, 0.12),
    theme.light.primary,
  ),
  dark: ink(
    theme.dark.card,
    theme.dark.foreground,
    theme.dark.mutedForeground,
    theme.dark.muted,
    theme.dark.primary,
  ),
} as const;

export function useAppTheme() {
  const scheme = useColorScheme();
  const dark = scheme === "dark";
  return {
    colors: dark ? theme.dark : theme.light,
    ink: dark ? inkSurface.dark : inkSurface.light,
    radius: theme.radius,
    shape,
    spacing,
    fontSizes,
    elevation: (level: 1 | 2 = 1) => elevation(level, dark),
    scheme: dark ? ("dark" as const) : ("light" as const),
  };
}
