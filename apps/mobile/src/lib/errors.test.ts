import { ApiError } from "@repo/api-client";
import { describeError } from "./errors";

const apiError = (code: ApiError["code"], extra: { message?: string; requestId?: string } = {}) =>
  new ApiError({
    code,
    message: extra.message ?? "raw server text",
    status: 400,
    requestId: extra.requestId,
  });

describe("describeError", () => {
  it("hides details of unknown thrown values", () => {
    expect(describeError(new Error("stack trace here"))).toEqual({
      title: "Something went wrong",
      description: "Please try again.",
      retryable: true,
    });
  });

  it("treats network failures as retryable and offline", () => {
    expect(describeError(apiError("NETWORK_ERROR"))).toMatchObject({
      title: "You're offline",
      retryable: true,
    });
  });

  it.each(["UNAUTHENTICATED", "FORBIDDEN", "NOT_FOUND"] as const)(
    "does not offer retry for %s",
    (code) => {
      expect(describeError(apiError(code)).retryable).toBe(false);
    },
  );

  it("passes validation messages through, since they are written for users", () => {
    expect(
      describeError(apiError("VALIDATION_FAILED", { message: "Phone is required" })).description,
    ).toBe("Phone is required");
  });

  it("never shows raw server text for unexpected errors but keeps a short support reference", () => {
    const result = describeError(apiError("INTERNAL_ERROR", { requestId: "0123456789abcdef" }));
    expect(result.description).toBe("Please try again in a moment (ref 01234567).");
    expect(result.description).not.toContain("raw server text");
  });

  it("explains subscription and verification requirements with the server's message", () => {
    expect(
      describeError(
        apiError("SUBSCRIPTION_REQUIRED", { message: "Subscribe to join this group." }),
      ),
    ).toMatchObject({ title: "Subscription needed", description: "Subscribe to join this group." });
    expect(describeError(apiError("EMAIL_NOT_VERIFIED")).title).toBe("Verify your email");
  });
});
