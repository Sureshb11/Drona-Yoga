import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// dotenv (used by Next.js and Expo) treats an unquoted `#` as a comment, so `KEY=#FC8019`
// silently loads as "" and the brand falls back to placeholders. Both apps' examples are
// checked here because this suite runs in Node; the mobile Jest suite has no Node types.
const examples = {
  web: new URL("../../.env.example", import.meta.url),
  mobile: new URL("../../../mobile/.env.example", import.meta.url),
};

describe.each(Object.entries(examples))("%s .env.example", (_app, file) => {
  it("quotes every hex colour so it is not read as a comment", () => {
    const lines = readFileSync(file, "utf8").split("\n");
    expect(lines.some((line) => line.includes("_COLOR="))).toBe(true);
    expect(lines.filter((line) => /^[A-Z0-9_]+=#/.test(line.trim()))).toEqual([]);
  });
});
