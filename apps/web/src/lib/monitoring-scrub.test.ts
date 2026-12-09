import { describe, expect, it } from "vitest";
import { PRIVATE_DATA_COLLECTION } from "./monitoring-scrub";

describe("PRIVATE_DATA_COLLECTION", () => {
  it("switches off every category Sentry 11 collects by default", () => {
    expect(PRIVATE_DATA_COLLECTION).toMatchObject({
      userInfo: false,
      cookies: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      stackFrameVariables: false,
      httpHeaders: { response: false },
    });
    expect(PRIVATE_DATA_COLLECTION.httpHeaders).toEqual({
      request: { allow: ["user-agent", "accept", "content-type"] },
      response: false,
    });
  });
});
