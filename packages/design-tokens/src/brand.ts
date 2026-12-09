import { assetRefSchema, emailSchema, hexColorSchema } from "@repo/validation";
import { z } from "zod";

/**
 * Brand configuration. The real brand identity is supplied via environment variables
 * (BRAND_NAME, BRAND_LOGO, BRAND_PRIMARY_COLOR, BRAND_SECONDARY_COLOR, BRAND_FONT and the optional
 * palette overrides, with the platform's public prefix). Components read brand values from here,
 * never from literals.
 */
const fontFamilySchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(
    /^[\w\s,'"-]+$/,
    "Font family may only contain letters, digits, spaces, quotes, commas and hyphens",
  );

export const brandConfigSchema = z.object({
  name: z.string().trim().min(1).max(60),
  logo: assetRefSchema,
  logoDark: assetRefSchema.optional(),
  primaryColor: hexColorSchema,
  secondaryColor: hexColorSchema,
  /**
   * Optional palette overrides. When unset, each is derived from the primary and secondary
   * colours. Text roles are adjusted by the theme where needed to meet WCAG AA.
   */
  accentColor: hexColorSchema.optional(),
  backgroundColor: hexColorSchema.optional(),
  textColor: hexColorSchema.optional(),
  mutedTextColor: hexColorSchema.optional(),
  successColor: hexColorSchema.optional(),
  dangerColor: hexColorSchema.optional(),
  /** Body font (CSS font-family list). Restricted charset: the value is rendered into a <style> tag. */
  fontFamily: fontFamilySchema,
  /** Display font for headings. Falls back to an elegant serif stack. */
  headingFontFamily: fontFamilySchema,
  tagline: z.string().trim().max(120).optional(),
  supportEmail: emailSchema.optional(),
});
export type BrandConfig = z.output<typeof brandConfigSchema>;
export type BrandInput = Partial<Record<keyof BrandConfig, string | undefined>>;

export const SYSTEM_FONT_STACK =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** System serif stack used for headings until a brand display font is supplied. */
export const SERIF_FONT_STACK =
  '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, ui-serif, serif';

/** Neutral placeholders used until the real brand assets are configured. */
export const PLACEHOLDER_BRAND: BrandConfig = {
  name: "Your Brand",
  logo: "/brand/logo.svg",
  primaryColor: "#2f6f62",
  secondaryColor: "#e9b872",
  fontFamily: SYSTEM_FONT_STACK,
  headingFontFamily: SERIF_FONT_STACK,
};

/** Merge configured values over the placeholders and validate the result. Empty strings count as unset. */
export function resolveBrand(input: BrandInput = {}): BrandConfig {
  const provided = Object.fromEntries(
    Object.entries(input).filter(([, value]) => typeof value === "string" && value.trim() !== ""),
  );
  return brandConfigSchema.parse({ ...PLACEHOLDER_BRAND, ...provided });
}
