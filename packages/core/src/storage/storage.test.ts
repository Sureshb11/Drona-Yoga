import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cleanFileName, detectFileType } from "./file-types";
import { createLocalStorageProvider, createMemoryStorageProvider } from "./provider";

const bytes = (...values: number[]) => new Uint8Array(values);
const text = (value: string) => new TextEncoder().encode(value);

describe("detectFileType", () => {
  it("recognises allowed types from their bytes, not their names", () => {
    expect(detectFileType(bytes(0xff, 0xd8, 0xff, 0xe0), "a.txt")?.mimeType).toBe("image/jpeg");
    expect(
      detectFileType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a), "a.pdf")?.mimeType,
    ).toBe("image/png");
    expect(detectFileType(text("RIFF\0\0\0\0WEBPVP8 "), "a.webp")?.mimeType).toBe("image/webp");
    expect(detectFileType(text("%PDF-1.4\n"), "plan.pdf")).toEqual({
      kind: "document",
      mimeType: "application/pdf",
    });
    expect(detectFileType(text("Breathe in, breathe out.\n"), "notes.txt")?.mimeType).toBe(
      "text/plain",
    );
  });

  it("only accepts Office files with the right extension and a ZIP body", () => {
    const zip = bytes(0x50, 0x4b, 0x03, 0x04, 0x14, 0x00);
    expect(detectFileType(zip, "plan.docx")?.kind).toBe("document");
    expect(detectFileType(zip, "plan.zip")).toBeNull();
    expect(detectFileType(text("not a zip"), "plan.docx")).toBeNull();
  });

  it("rejects executables, HTML and binary text files", () => {
    expect(detectFileType(bytes(0x4d, 0x5a, 0x90, 0x00), "photo.png")).toBeNull();
    expect(detectFileType(bytes(0x68, 0x00, 0x69), "notes.txt")).toBeNull();
    expect(detectFileType(text("<html><script>alert(1)</script>"), "page.html")).toBeNull();
  });

  it("cleans file names for display and download headers", () => {
    expect(cleanFileName('../../etc/"passwd"\n')).toBe('"passwd"');
    expect(cleanFileName("   ")).toBe("file");
    const long = cleanFileName(`${"a".repeat(300)}.pdf`);
    expect(long.length).toBe(200);
    expect(long.endsWith(".pdf")).toBe(true);
  });
});

describe("storage providers", () => {
  const dirs: string[] = [];
  afterAll(async () => {
    for (const dir of dirs) await rm(dir, { recursive: true, force: true });
  });

  it("stores and reads files on local disk without overwriting", async () => {
    const dir = await mkdtemp(join(tmpdir(), "drona-storage-"));
    dirs.push(dir);
    const storage = createLocalStorageProvider(dir);
    await storage.put("batches/abc/file-1", text("hello"), "text/plain");
    expect(await storage.get("batches/abc/file-1")).toEqual(text("hello"));
    expect(await storage.get("batches/abc/missing")).toBeNull();
    await expect(storage.put("batches/abc/file-1", text("again"), "text/plain")).rejects.toThrow();
  });

  it("refuses keys that could escape the storage root", async () => {
    const dir = await mkdtemp(join(tmpdir(), "drona-storage-"));
    dirs.push(dir);
    for (const storage of [createLocalStorageProvider(dir), createMemoryStorageProvider()]) {
      for (const key of ["../outside", "/etc/passwd", "a//b", "A/B", "batches/../../x"]) {
        await expect(storage.put(key, text("x"), "text/plain")).rejects.toThrow(
          "Invalid storage key",
        );
      }
    }
  });
});
