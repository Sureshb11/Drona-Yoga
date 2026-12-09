import { contrastRatio } from "@repo/design-tokens";
import { inkSurface } from "./theme";

// The ink surface (hero cards, tab bar) carries text; every text role must stay readable on it
// whatever brand colours are configured.
describe("inkSurface", () => {
  it.each(["light", "dark"] as const)("meets WCAG AA for text in %s mode", (scheme) => {
    const ink = inkSurface[scheme];
    for (const surface of [ink.bg, ink.raised]) {
      expect(contrastRatio(ink.fg, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink.muted, surface)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(ink.brand, surface)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
