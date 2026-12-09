import type { BrandConfig } from "./brand";
import { INK, WHITE, contrastRatio, ensureContrast, mix, readableForeground } from "./color";

/** Semantic colour tokens. Names match the shadcn/ui CSS variable convention. */
export interface SemanticColors {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  /** Brand fill (buttons, active states). Pair with primaryForeground. */
  primary: string;
  primaryForeground: string;
  /** Brand colour for text, links and icons on surfaces: the primary, adjusted to meet AA. */
  primaryStrong: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  border: string;
  input: string;
  ring: string;
  /** Status colours: used as text/icon on a tint of themselves, or as a solid with its foreground. */
  success: string;
  successForeground: string;
  warning: string;
  warningForeground: string;
  info: string;
  infoForeground: string;
}

export interface Theme {
  light: SemanticColors;
  dark: SemanticColors;
  /** Base corner radius in px; web multiplies it into sm/md/lg/xl. */
  radius: number;
  fontFamily: string;
  headingFontFamily: string;
}

/** Spacing scale (px) for mobile. Web uses the Tailwind scale, which matches 4px steps. */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, "2xl": 32, "3xl": 48 } as const;
export const fontSizes = { xs: 12, sm: 14, md: 16, lg: 18, xl: 20, "2xl": 24, "3xl": 30 } as const;

const DESTRUCTIVE = "#dc2626";

/** Status hues are fixed (not brand-derived) so meaning stays consistent across rebrands. */
const STATUS = {
  light: { success: "#15803d", warning: "#b45309", info: "#1d4ed8" },
  dark: { success: "#4ade80", warning: "#fbbf24", info: "#60a5fa" },
} as const;

export function buildTheme(brand: BrandConfig): Theme {
  const { primaryColor: primary, secondaryColor: secondary } = brand;

  // Light scheme. Without overrides: an ivory page tinted by the secondary colour, white cards and
  // ink lightly tinted by the primary colour. Configured palette colours replace these defaults.
  const background = brand.backgroundColor ?? mix(secondary, WHITE, 0.95);
  const ink = brand.textColor ?? mix(INK, primary, 0.12);
  const card = WHITE;
  const accent = brand.accentColor ?? mix(primary, WHITE, 0.9);
  const muted = brand.accentColor ?? mix(secondary, WHITE, 0.86);
  const surfaces = [background, card, muted];
  const success = ensureContrast(brand.successColor ?? STATUS.light.success, surfaces);
  const destructive = ensureContrast(brand.dangerColor ?? DESTRUCTIVE, surfaces);
  const warning = ensureContrast(STATUS.light.warning, surfaces);
  const info = ensureContrast(STATUS.light.info, surfaces);
  const light: SemanticColors = {
    background,
    foreground: ink,
    card,
    cardForeground: ink,
    popover: card,
    popoverForeground: ink,
    primary,
    primaryForeground: readableForeground(primary, ink),
    primaryStrong: ensureContrast(primary, surfaces),
    secondary,
    secondaryForeground: readableForeground(secondary, ink),
    muted,
    mutedForeground: ensureContrast(brand.mutedTextColor ?? "#57534e", surfaces),
    accent,
    accentForeground: ensureContrast(mix(primary, INK, 0.45), [accent]),
    destructive,
    destructiveForeground: readableForeground(destructive, ink),
    border: brand.accentColor
      ? mix(brand.accentColor, "#d6d3d1", 0.55)
      : mix(secondary, "#d6d3d1", 0.75),
    input: brand.accentColor
      ? mix(brand.accentColor, "#d6d3d1", 0.75)
      : mix(secondary, "#d6d3d1", 0.6),
    ring: primary,
    success,
    successForeground: readableForeground(success, ink),
    warning,
    warningForeground: readableForeground(warning),
    info,
    infoForeground: readableForeground(info),
  };

  const darkPrimary = mix(primary, WHITE, 0.2);
  const darkSecondary = mix(secondary, INK, 0.15);
  const darkSurface = mix(INK, primary, 0.08);
  const darkCard = mix(INK, primary, 0.14);
  const darkMuted = mix(INK, primary, 0.2);
  const darkSurfaces = [darkSurface, darkCard, darkMuted];
  const darkSuccess = ensureContrast(
    brand.successColor ? mix(brand.successColor, WHITE, 0.3) : STATUS.dark.success,
    darkSurfaces,
  );
  const darkDestructive = ensureContrast(
    brand.dangerColor ? mix(brand.dangerColor, WHITE, 0.1) : "#ef4444",
    darkSurfaces,
  );
  const dark: SemanticColors = {
    background: darkSurface,
    foreground: "#f5f5f4",
    card: darkCard,
    cardForeground: "#f5f5f4",
    popover: darkCard,
    popoverForeground: "#f5f5f4",
    primary: darkPrimary,
    primaryForeground: readableForeground(darkPrimary),
    primaryStrong: ensureContrast(darkPrimary, [darkSurface, darkCard]),
    secondary: darkSecondary,
    secondaryForeground: readableForeground(darkSecondary),
    muted: darkMuted,
    mutedForeground: "#a8a29e",
    accent: mix(primary, INK, 0.7),
    accentForeground: "#f5f5f4",
    destructive: darkDestructive,
    destructiveForeground: readableForeground(darkDestructive),
    border: mix(INK, primary, 0.26),
    input: mix(INK, primary, 0.32),
    ring: darkPrimary,
    success: darkSuccess,
    successForeground: readableForeground(darkSuccess),
    warning: STATUS.dark.warning,
    warningForeground: readableForeground(STATUS.dark.warning),
    info: STATUS.dark.info,
    infoForeground: readableForeground(STATUS.dark.info),
  };

  return {
    light,
    dark,
    radius: 12,
    fontFamily: brand.fontFamily,
    headingFontFamily: brand.headingFontFamily,
  };
}

/** Text/background pairs that must meet WCAG AA (4.5:1 for normal text). */
const CONTRAST_PAIRS: ReadonlyArray<[keyof SemanticColors, keyof SemanticColors]> = [
  ["foreground", "background"],
  ["primaryForeground", "primary"],
  ["secondaryForeground", "secondary"],
  ["mutedForeground", "muted"],
  ["accentForeground", "accent"],
  ["cardForeground", "card"],
  ["success", "background"],
  ["warning", "background"],
  ["info", "background"],
  ["success", "card"],
  ["warning", "card"],
  ["primaryStrong", "card"],
  ["primaryStrong", "background"],
  ["mutedForeground", "background"],
  ["mutedForeground", "card"],
  ["destructive", "background"],
  ["destructiveForeground", "destructive"],
  ["successForeground", "success"],
  // Status text on tinted surfaces (badges).
  ["success", "muted"],
  ["warning", "muted"],
  ["info", "muted"],
  ["destructive", "muted"],
];

export interface ContrastIssue {
  scheme: "light" | "dark";
  pair: string;
  ratio: number;
}

/** Lists token pairs below WCAG AA so a new brand palette can be checked before release. */
export function auditContrast(theme: Theme, minimum = 4.5): ContrastIssue[] {
  const issues: ContrastIssue[] = [];
  for (const scheme of ["light", "dark"] as const) {
    for (const [fg, bg] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(theme[scheme][fg], theme[scheme][bg]);
      if (ratio < minimum) {
        issues.push({ scheme, pair: `${fg}/${bg}`, ratio: Math.round(ratio * 100) / 100 });
      }
    }
  }
  return issues;
}
