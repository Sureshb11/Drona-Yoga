import { describe, expect, it } from "vitest";
import {
  PLACEHOLDER_BRAND,
  auditContrast,
  buildTheme,
  contrastRatio,
  ensureContrast,
  readableForeground,
  resolveBrand,
  statusLabel,
  statusTone,
  toCssVariables,
} from "./index";

describe("colour helpers", () => {
  it("computes WCAG contrast ratios", () => {
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1, 5);
  });

  it("picks a readable foreground", () => {
    expect(readableForeground("#111111")).toBe("#ffffff");
    expect(readableForeground("#f5f5f5")).toBe("#0a0a0a");
  });
});

describe("ensureContrast", () => {
  it("returns the colour unchanged when it already passes", () => {
    expect(ensureContrast("#242424", ["#ffffff"])).toBe("#242424");
  });

  it("darkens a light colour on light surfaces until it passes", () => {
    const adjusted = ensureContrast("#fc8019", ["#ffffff", "#fffcf8"]);
    expect(adjusted).not.toBe("#fc8019");
    expect(contrastRatio(adjusted, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(adjusted, "#fffcf8")).toBeGreaterThanOrEqual(4.5);
  });

  it("lightens a dark colour on dark surfaces", () => {
    const adjusted = ensureContrast("#444444", ["#111111"]);
    expect(contrastRatio(adjusted, "#111111")).toBeGreaterThanOrEqual(4.5);
  });

  it("uses a readable brand ink for button text when available", () => {
    expect(readableForeground("#fc8019", "#242424")).toBe("#242424");
    // Brand ink that is too light falls back to the default ink.
    expect(readableForeground("#fc8019", "#999999")).toBe("#0a0a0a");
  });
});

describe("brand", () => {
  it("falls back to placeholders when nothing is configured", () => {
    expect(resolveBrand()).toEqual(PLACEHOLDER_BRAND);
    expect(resolveBrand({ name: "", primaryColor: "  " })).toEqual(PLACEHOLDER_BRAND);
  });

  it("applies and normalises configured values", () => {
    const brand = resolveBrand({
      name: "Studio",
      primaryColor: "#ABC",
      logo: "https://cdn.example.com/l.svg",
    });
    expect(brand.name).toBe("Studio");
    expect(brand.primaryColor).toBe("#aabbcc");
    expect(brand.logo).toBe("https://cdn.example.com/l.svg");
  });

  it("rejects values that could inject CSS", () => {
    expect(() => resolveBrand({ fontFamily: "x;}</style><script>" })).toThrow();
    expect(() => resolveBrand({ primaryColor: "red;background:url(x)" })).toThrow();
  });
});

describe("theme", () => {
  it("meets WCAG AA for the placeholder brand", () => {
    expect(auditContrast(buildTheme(resolveBrand()))).toEqual([]);
  });

  // The configured orange palette (spec values) must produce an AA-compliant theme.
  const orangePalette = resolveBrand({
    name: "Orange Studio",
    primaryColor: "#FC8019",
    secondaryColor: "#E86B0C",
    accentColor: "#FFF1E6",
    backgroundColor: "#FFFCF8",
    textColor: "#242424",
    mutedTextColor: "#777777",
    successColor: "#16865B",
    dangerColor: "#D64545",
  });

  it("meets WCAG AA for a configured orange palette", () => {
    expect(auditContrast(buildTheme(orangePalette))).toEqual([]);
  });

  it("keeps configured fills and surfaces exactly, adjusting only text roles", () => {
    const { light } = buildTheme(orangePalette);
    expect(light.primary).toBe("#fc8019");
    expect(light.secondary).toBe("#e86b0c");
    expect(light.background).toBe("#fffcf8");
    expect(light.accent).toBe("#fff1e6");
    expect(light.foreground).toBe("#242424");
    expect(light.primaryForeground).toBe("#242424");
    expect(light.primaryStrong).not.toBe("#fc8019");
    expect(contrastRatio(light.mutedForeground, light.background)).toBeGreaterThanOrEqual(4.5);
  });

  it("reports pairs below AA", () => {
    const theme = buildTheme(resolveBrand());
    theme.light.mutedForeground = "#eeeeee";
    expect(auditContrast(theme)).toContainEqual(
      expect.objectContaining({ scheme: "light", pair: "mutedForeground/muted" }),
    );
  });

  it("renders CSS variables for light and dark schemes", () => {
    const css = toCssVariables(buildTheme(resolveBrand({ primaryColor: "#123456" })));
    expect(css).toContain(":root{");
    expect(css).toContain("--primary:#123456;");
    expect(css).toContain("--primary-foreground:#ffffff;");
    expect(css).toContain(".dark{");
    expect(css).toContain("--radius:0.75rem;");
    expect(css).toContain("--font-display:");
    expect(css).toContain("--success:");
  });
});

describe("status", () => {
  it("maps statuses to tones with a neutral fallback", () => {
    expect(statusTone("active")).toBe("success");
    expect(statusTone("pending_payment")).toBe("warning");
    expect(statusTone("expired")).toBe("danger");
    expect(statusTone("something_new")).toBe("neutral");
  });

  it("labels statuses in sentence case", () => {
    expect(statusLabel("pending_payment")).toBe("Pending payment");
    expect(statusLabel("live")).toBe("Live now");
  });
});
