import type { SemanticColors, Theme } from "./theme";

const toKebab = (key: string) => key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function declarations(colors: SemanticColors): string {
  return Object.entries(colors)
    .map(([key, value]) => `--${toKebab(key)}:${value};`)
    .join("");
}

/**
 * Renders the theme as CSS custom properties for the web app:
 * `:root` holds light tokens, `.dark` holds dark tokens. Tailwind maps them via `@theme inline`.
 * All inputs are validated (hex colours, restricted font charset), so the output is safe to inline.
 */
export function toCssVariables(theme: Theme): string {
  const shared = `--radius:${theme.radius / 16}rem;--font-brand:${theme.fontFamily};--font-display:${theme.headingFontFamily};`;
  return `:root{${shared}${declarations(theme.light)}}.dark{${declarations(theme.dark)}}`;
}
