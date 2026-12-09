import { buildTheme, resolveBrand, toCssVariables } from "@repo/design-tokens";
import { clientEnv } from "@/env/client";

/** The active brand: configured values over neutral placeholders. Read brand data only from here. */
export const brand = resolveBrand({
  name: clientEnv.NEXT_PUBLIC_BRAND_NAME,
  logo: clientEnv.NEXT_PUBLIC_BRAND_LOGO,
  primaryColor: clientEnv.NEXT_PUBLIC_BRAND_PRIMARY_COLOR,
  secondaryColor: clientEnv.NEXT_PUBLIC_BRAND_SECONDARY_COLOR,
  accentColor: clientEnv.NEXT_PUBLIC_BRAND_ACCENT_COLOR,
  backgroundColor: clientEnv.NEXT_PUBLIC_BRAND_BACKGROUND_COLOR,
  textColor: clientEnv.NEXT_PUBLIC_BRAND_TEXT_COLOR,
  mutedTextColor: clientEnv.NEXT_PUBLIC_BRAND_MUTED_TEXT_COLOR,
  successColor: clientEnv.NEXT_PUBLIC_BRAND_SUCCESS_COLOR,
  dangerColor: clientEnv.NEXT_PUBLIC_BRAND_DANGER_COLOR,
  fontFamily: clientEnv.NEXT_PUBLIC_BRAND_FONT,
  headingFontFamily: clientEnv.NEXT_PUBLIC_BRAND_HEADING_FONT,
  tagline: clientEnv.NEXT_PUBLIC_BRAND_TAGLINE,
  supportEmail: clientEnv.NEXT_PUBLIC_SUPPORT_EMAIL,
});

export const theme = buildTheme(brand);

/** CSS custom properties for the root layout. Inputs are schema-validated, so inlining is safe. */
export const themeCss = toCssVariables(theme);
