import { describe, expect, it } from "vitest";
import { homeForRole, postLoginPath, safeNextPath } from "./auth-redirect";

describe("safeNextPath", () => {
  it.each(["/student", "/admin/users?q=a"])("allows same-site path %s", (path) => {
    expect(safeNextPath(path)).toBe(path);
  });
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "student",
    "",
    null,
    "/a\nb",
  ])("rejects %s", (path) => {
    expect(safeNextPath(path)).toBeNull();
  });
});

describe("homeForRole", () => {
  it("maps each role to its workspace", () => {
    expect(homeForRole("student")).toBe("/student");
    expect(homeForRole("instructor")).toBe("/instructor");
    expect(homeForRole("super_admin")).toBe("/admin");
  });
});

describe("postLoginPath", () => {
  it("follows next inside the user's own workspace or on public pages", () => {
    expect(postLoginPath("/admin/users?q=a", "super_admin")).toBe("/admin/users?q=a");
    expect(postLoginPath("/membership", "student")).toBe("/membership");
  });
  it("ignores next into another role's workspace", () => {
    expect(postLoginPath("/admin", "student")).toBe("/student");
    expect(postLoginPath("/student/plans", "instructor")).toBe("/instructor");
  });
  it("does not treat a lookalike prefix as a workspace", () => {
    expect(postLoginPath("/administrators", "student")).toBe("/administrators");
  });
  it("falls back to the workspace for unsafe or missing next", () => {
    expect(postLoginPath("//evil.example", "student")).toBe("/student");
    expect(postLoginPath(null, "super_admin")).toBe("/admin");
  });
});
