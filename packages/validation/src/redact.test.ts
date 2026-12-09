import { describe, expect, it } from "vitest";
import { scrubBreadcrumb, scrubEvent, scrubUrl } from "./redact";

describe("scrubUrl", () => {
  it("filters reset and verification tokens and Razorpay values, keeping other params", () => {
    expect(scrubUrl("https://app.test/reset-password?token=abc.def&next=%2Fstudent")).toBe(
      "https://app.test/reset-password?token=[Filtered]&next=%2Fstudent",
    );
    expect(scrubUrl("/verify-email?TOKEN=x#top")).toBe("/verify-email?TOKEN=[Filtered]#top");
    expect(scrubUrl("/pay?razorpay_signature=s&razorpay_payment_id=p&plan=q")).toBe(
      "/pay?razorpay_signature=[Filtered]&razorpay_payment_id=[Filtered]&plan=q",
    );
  });

  it("leaves URLs without a query untouched", () => {
    expect(scrubUrl("/student/classes/123")).toBe("/student/classes/123");
  });
});

describe("scrubEvent", () => {
  it("removes bodies, cookies, query strings and auth headers, and scrubs breadcrumbs", () => {
    const event = scrubEvent({
      request: {
        url: "https://app.test/api/v1/auth/reset-password?token=t",
        query_string: "token=t",
        data: { password: "hunter2" },
        cookies: { session: "s" },
        headers: { Authorization: "Bearer x", Cookie: "a=b", "user-agent": "UA" },
      },
      breadcrumbs: [{ data: { url: "/verify-email?token=t", method: "GET" } }, {}],
    });
    expect(event.request).toEqual({
      url: "https://app.test/api/v1/auth/reset-password?token=[Filtered]",
      headers: { "user-agent": "UA" },
    });
    expect(event.breadcrumbs?.[0]?.data).toEqual({
      url: "/verify-email?token=[Filtered]",
      method: "GET",
    });
  });

  it("scrubs navigation breadcrumbs (from and to)", () => {
    expect(scrubBreadcrumb({ data: { from: "/a?code=1", to: "/b?token=2" } }).data).toEqual({
      from: "/a?code=[Filtered]",
      to: "/b?token=[Filtered]",
    });
  });
});
