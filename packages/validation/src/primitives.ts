import { z } from "zod";

/** Email address: trimmed, lower-cased, RFC length limit. */
export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

/**
 * Password policy for credential sign-up / reset. Length-based (NIST SP 800-63B):
 * no composition rules, generous maximum so passphrases work.
 */
export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;
export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Password must be at least ${PASSWORD_MIN_LENGTH} characters`)
  .max(PASSWORD_MAX_LENGTH, `Password must be at most ${PASSWORD_MAX_LENGTH} characters`);

/** A person's display name. */
export const personNameSchema = z.string().trim().min(1).max(100);

/** UUID (the platform uses UUIDv7 primary keys). */
export const uuidSchema = z.uuid();

/** Phone number in E.164 format, e.g. +919876543210. */
export const phoneE164Schema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, "Phone number must be in international format, e.g. +919876543210");

/** URL-safe slug: lower-case letters, digits and single hyphens. */
export const slugSchema = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lower-case letters, digits and hyphens");

/** Absolute http(s) URL. */
export const httpUrlSchema = z.url({ protocol: /^https?$/ });

/** A static asset reference: either a root-relative path ("/brand/logo.svg") or an http(s) URL. */
export const assetRefSchema = z.union([
  z.string().regex(/^\/(?!\/)[^\s]*$/, "Must be a root-relative path or an http(s) URL"),
  httpUrlSchema,
]);

/** Hex colour (#rgb or #rrggbb), normalised to lower-case #rrggbb. */
export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "Must be a hex colour like #2f6f62")
  .transform((value) => {
    const hex = value.slice(1).toLowerCase();
    return hex.length === 3
      ? `#${hex
          .split("")
          .map((c) => c + c)
          .join("")}`
      : `#${hex}`;
  });

/** IANA time zone name, e.g. "Asia/Kolkata". */
export const timeZoneSchema = z
  .string()
  .min(1)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, "Unknown time zone");

/** ISO 4217 currency code. */
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, "Must be an ISO 4217 code");

/** Money in integer minor units (paise for INR). Never use floats for money. */
export const minorUnitAmountSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);

/** ISO-8601 timestamp with offset. */
export const isoDateTimeSchema = z.iso.datetime({ offset: true });

/** Cursor pagination query (`?cursor=…&limit=…`). */
export const PAGE_LIMIT_DEFAULT = 20;
export const PAGE_LIMIT_MAX = 100;
export const paginationQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
  limit: z.coerce.number().int().min(1).max(PAGE_LIMIT_MAX).default(PAGE_LIMIT_DEFAULT),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
