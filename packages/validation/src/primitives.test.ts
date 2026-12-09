import { describe, expect, it } from "vitest";
import {
  assetRefSchema,
  emailSchema,
  hexColorSchema,
  paginationQuerySchema,
  passwordSchema,
  phoneE164Schema,
  slugSchema,
  timeZoneSchema,
} from "./primitives";

describe("primitives", () => {
  it("normalises email addresses", () => {
    expect(emailSchema.parse("  Student@Example.COM ")).toBe("student@example.com");
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("enforces password length bounds", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(passwordSchema.safeParse("a long passphrase").success).toBe(true);
    expect(passwordSchema.safeParse("x".repeat(129)).success).toBe(false);
  });

  it("accepts E.164 phone numbers only", () => {
    expect(phoneE164Schema.safeParse("+919876543210").success).toBe(true);
    expect(phoneE164Schema.safeParse("9876543210").success).toBe(false);
  });

  it("normalises hex colours", () => {
    expect(hexColorSchema.parse("#ABC")).toBe("#aabbcc");
    expect(hexColorSchema.parse("#2F6F62")).toBe("#2f6f62");
    expect(hexColorSchema.safeParse("red").success).toBe(false);
  });

  it("validates slugs, time zones and asset references", () => {
    expect(slugSchema.safeParse("morning-hatha-01").success).toBe(true);
    expect(slugSchema.safeParse("Bad Slug").success).toBe(false);
    expect(timeZoneSchema.safeParse("Asia/Kolkata").success).toBe(true);
    expect(timeZoneSchema.safeParse("Mars/Olympus").success).toBe(false);
    expect(assetRefSchema.safeParse("/brand/logo.svg").success).toBe(true);
    expect(assetRefSchema.safeParse("https://cdn.example.com/logo.png").success).toBe(true);
    expect(assetRefSchema.safeParse("//evil.example.com/x.svg").success).toBe(false);
    expect(assetRefSchema.safeParse("javascript:alert(1)").success).toBe(false);
  });

  it("applies pagination defaults and limits", () => {
    expect(paginationQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(paginationQuerySchema.parse({ limit: "50" }).limit).toBe(50);
    expect(paginationQuerySchema.safeParse({ limit: "500" }).success).toBe(false);
  });
});
