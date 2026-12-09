import { HOME_PATH, notificationRoute, resolveIncomingLink } from "./links";

const ID = "0190f3a2-7b1c-7d4e-9f00-123456789abc";

describe("resolveIncomingLink", () => {
  it.each([
    [`https://yoga.example.com/student/classes/${ID}/live`, `/classes/${ID}`],
    [`https://yoga.example.com/student/classes/${ID}`, `/classes/${ID}`],
    ["https://yoga.example.com/student/classes", "/classes"],
    [`https://yoga.example.com/student/messages/${ID}`, `/groups/${ID}`],
    [`https://yoga.example.com/student/batches/${ID}/`, `/batches/${ID}`],
    [`https://yoga.example.com/student/payments/${ID}?ok=1`, `/membership/${ID}`],
    ["https://yoga.example.com/student/plans/add-ons", "/membership/plans"],
    ["https://yoga.example.com/student/attendance", "/attendance"],
    ["https://yoga.example.com/student", HOME_PATH],
    [`yogaclassroom://classes/${ID}`, `/classes/${ID}`],
    ["yogaclassroom://membership", "/membership"],
    [`/groups/${ID}`, `/groups/${ID}`],
  ])("maps %s to %s", (input, expected) => {
    expect(resolveIncomingLink(input)).toBe(expected);
  });

  it("keeps a well-formed token on email links and drops other parameters", () => {
    expect(resolveIncomingLink("https://yoga.example.com/verify-email?token=abc.DEF-123&x=1")).toBe(
      "/verify-email?token=abc.DEF-123",
    );
    expect(resolveIncomingLink("https://yoga.example.com/reset-password?token=<script>")).toBe(
      "/reset-password",
    );
  });

  it("keeps the invite flag on a teacher invite link, and only there", () => {
    expect(
      resolveIncomingLink("https://yoga.example.com/reset-password?token=abc123&invite=1&x=2"),
    ).toBe("/reset-password?token=abc123&invite=1");
    expect(resolveIncomingLink("yogaclassroom://reset-password?token=abc123&invite=1")).toBe(
      "/reset-password?token=abc123&invite=1",
    );
    expect(
      resolveIncomingLink("https://yoga.example.com/reset-password?token=abc&invite=yes"),
    ).toBe("/reset-password?token=abc");
    expect(resolveIncomingLink("https://yoga.example.com/verify-email?token=abc&invite=1")).toBe(
      "/verify-email?token=abc",
    );
  });

  it("sends unknown or malformed links Home", () => {
    expect(resolveIncomingLink("https://yoga.example.com/admin/users")).toBe(HOME_PATH);
    expect(resolveIncomingLink("https://yoga.example.com/student/classes/not-a-uuid")).toBe(
      HOME_PATH,
    );
    expect(resolveIncomingLink("yogaclassroom://dev/components")).toBe(HOME_PATH);
    expect(resolveIncomingLink("")).toBe(HOME_PATH);
  });
});

describe("notificationRoute", () => {
  it("accepts the paths the server builds", () => {
    expect(notificationRoute(`/classes/${ID}`)).toBe(`/classes/${ID}`);
    expect(notificationRoute(`/membership/${ID}`)).toBe(`/membership/${ID}`);
    expect(notificationRoute("/membership")).toBe("/membership");
  });

  it("rejects anything else", () => {
    expect(notificationRoute("https://evil.example.com")).toBeNull();
    expect(notificationRoute("/classes/../admin")).toBeNull();
    expect(notificationRoute(42)).toBeNull();
    expect(notificationRoute(null)).toBeNull();
  });
});
