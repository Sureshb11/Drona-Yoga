import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  API_BASE_PATH,
  ERROR_CODES,
  dataEnvelope,
  errorEnvelopeSchema,
  healthEnvelopeSchema,
  httpStatusForError,
  listEnvelope,
} from "./index";

describe("contracts", () => {
  it("exposes the versioned base path", () => {
    expect(API_BASE_PATH).toBe("/api/v1");
  });

  it("maps every error code to an HTTP error status", () => {
    for (const code of ERROR_CODES) {
      expect(httpStatusForError(code)).toBeGreaterThanOrEqual(400);
    }
    expect(httpStatusForError("SUBSCRIPTION_REQUIRED")).toBe(403);
  });

  it("parses data and list envelopes", () => {
    expect(dataEnvelope(z.number()).parse({ data: 1 })).toEqual({ data: 1 });
    expect(
      listEnvelope(z.string()).parse({ data: ["a"], page: { nextCursor: null } }).data,
    ).toEqual(["a"]);
  });

  it("rejects unknown error codes", () => {
    expect(errorEnvelopeSchema.safeParse({ error: { code: "TEAPOT", message: "x" } }).success).toBe(
      false,
    );
  });

  it("parses a health response", () => {
    const parsed = healthEnvelopeSchema.parse({
      data: { status: "ok", version: "0.0.0", time: new Date().toISOString() },
    });
    expect(parsed.data.status).toBe("ok");
  });
});
