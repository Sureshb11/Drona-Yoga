import { describe, expect, it } from "vitest";
import { AppError, isAppError } from "./errors";

describe("isAppError", () => {
  it("recognises AppErrors, including ones from another copy of the module", () => {
    expect(isAppError(new AppError("NOT_FOUND", "Missing"))).toBe(true);
    const foreign = Object.assign(new Error("x"), { [Symbol.for("@repo/core/AppError")]: true });
    expect(isAppError(foreign)).toBe(true);
  });
  it("rejects look-alikes without the brand", () => {
    expect(isAppError(Object.assign(new Error("x"), { name: "AppError", code: "FORBIDDEN" }))).toBe(
      false,
    );
    expect(isAppError(null)).toBe(false);
    expect(isAppError("AppError")).toBe(false);
  });
});
