/** Colour helpers used to derive accessible theme tokens from brand colours. Inputs are #rrggbb. */

export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export function hexToRgb(hex: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match?.[1]) throw new Error(`Expected #rrggbb colour, received "${hex}"`);
  const value = Number.parseInt(match[1], 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const channel = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

/** WCAG 2.x relative luminance. */
export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const linear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

/** WCAG contrast ratio between two colours (1–21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [
    number,
    number,
  ];
  return (hi + 0.05) / (lo + 0.05);
}

/** Mix `a` toward `b` by `amount` (0 = a, 1 = b). */
export function mix(a: string, b: string, amount: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex({
    r: ca.r + (cb.r - ca.r) * amount,
    g: ca.g + (cb.g - ca.g) * amount,
    b: ca.b + (cb.b - ca.b) * amount,
  });
}

export const WHITE = "#ffffff";
export const INK = "#0a0a0a";

/**
 * Picks white or the dark ink, whichever contrasts more with `background`. A brand text colour
 * can be passed as `dark` so buttons use the brand ink when it is readable enough.
 */
export function readableForeground(background: string, dark: string = INK): string {
  const darkInk = contrastRatio(background, dark) >= 4.5 ? dark : INK;
  return contrastRatio(background, WHITE) >= contrastRatio(background, darkInk) ? WHITE : darkInk;
}

/**
 * Returns `color`, darkened (or lightened, on dark surfaces) in small steps until it meets
 * `minimum` contrast against every background. Lets a brand palette be used as configured while
 * text roles still meet WCAG AA.
 */
export function ensureContrast(
  color: string,
  backgrounds: readonly string[],
  minimum = 4.5,
): string {
  const passes = (c: string) => backgrounds.every((bg) => contrastRatio(c, bg) >= minimum);
  if (passes(color)) return color;
  const darkSurfaces = backgrounds.every((bg) => relativeLuminance(bg) < 0.18);
  const target = darkSurfaces ? WHITE : INK;
  for (let step = 1; step <= 50; step++) {
    const candidate = mix(color, target, step / 50);
    if (passes(candidate)) return candidate;
  }
  return target;
}
