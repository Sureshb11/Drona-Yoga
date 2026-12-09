import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_NAVIGATION, AREA_LIVE_HOME, visibleNavigation, type AppArea } from "./navigation";

const APP_DIR = join(import.meta.dirname, "..", "app");
const AREAS: AppArea[] = ["student", "instructor", "admin"];

function pagesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return pagesUnder(path);
    return entry.name === "page.tsx" ? [path] : [];
  });
}

/** "/student/(shell)/batches/[batchId]/page.tsx" → "/student/batches/[batchId]" */
function routeOf(file: string): string {
  const parts = relative(APP_DIR, file)
    .split(sep)
    .slice(0, -1)
    .filter((part) => !part.startsWith("("));
  return `/${parts.join("/")}`;
}

const areaPages = AREAS.flatMap((area) => pagesUnder(join(APP_DIR, area)));
const fixturePages = areaPages.filter((file) =>
  readFileSync(file, "utf8").includes("@/server/data/queries"),
);

describe("role-area pages on development data", () => {
  it("finds the area pages", () => {
    expect(areaPages.length).toBeGreaterThan(20);
    expect(fixturePages.length).toBeGreaterThan(0);
  });

  it.each(fixturePages.map((file) => [routeOf(file), file]))(
    "%s calls requireUiPreview()",
    (_route, file) => {
      expect(readFileSync(file, "utf8")).toMatch(/requireUiPreview\(/);
    },
  );

  it("are the only pages that call requireUiPreview()", () => {
    const gated = areaPages.filter((file) =>
      readFileSync(file, "utf8").includes("requireUiPreview("),
    );
    expect(gated.map(routeOf).sort()).toEqual(fixturePages.map(routeOf).sort());
  });

  it("area layouts don't gate the whole area", () => {
    for (const area of AREAS) {
      const layout = readFileSync(join(APP_DIR, area, "layout.tsx"), "utf8");
      expect(layout).not.toMatch(/requireUiPreview/);
    }
  });

  it("are marked preview in the navigation, and live pages are not", () => {
    const fixtureRoutes = new Set(fixturePages.map(routeOf));
    for (const area of AREAS) {
      for (const item of APP_NAVIGATION[area].flatMap((section) => section.items)) {
        expect([item.href, Boolean(item.preview)]).toEqual([
          item.href,
          fixtureRoutes.has(item.href),
        ]);
      }
    }
  });
});

describe("visibleNavigation", () => {
  it("keeps everything in the UI preview", () => {
    expect(visibleNavigation("admin", true)).toBe(APP_NAVIGATION.admin);
  });

  it.each(AREAS)("drops preview pages and empty sections for %s", (area) => {
    const sections = visibleNavigation(area, false);
    const items = sections.flatMap((section) => section.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.some((item) => item.preview)).toBe(false);
    expect(sections.every((section) => section.items.length > 0)).toBe(true);
    expect(items.map((item) => item.href)).toContain(AREA_LIVE_HOME[area]);
  });
});
