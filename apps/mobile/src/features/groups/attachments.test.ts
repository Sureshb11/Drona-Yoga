import { checkPendingFile, type PendingFile } from "./attachments";

jest.mock("@/lib/api", () => ({ api: {} }));
jest.mock("expo-image-picker", () => ({}));
jest.mock("expo-document-picker", () => ({}));
jest.mock("expo-file-system", () => ({}));

const file = (extra: Partial<PendingFile>): PendingFile => ({
  key: "k",
  uri: "file:///x",
  name: "x.jpg",
  mimeType: "image/jpeg",
  size: 1000,
  kind: "image",
  ...extra,
});

describe("checkPendingFile", () => {
  it("accepts allowed photos and documents under 4 MB", () => {
    expect(checkPendingFile(file({}))).toBeNull();
    expect(
      checkPendingFile(file({ kind: "document", name: "plan.pdf", mimeType: "application/pdf" })),
    ).toBeNull();
  });

  it("rejects large files and unsupported types before uploading", () => {
    expect(checkPendingFile(file({ size: 5 * 1024 * 1024 }))).toMatch(/larger than 4 MB/);
    expect(checkPendingFile(file({ mimeType: "image/heic", name: "x.heic" }))).toMatch(
      /isn't a supported file type/,
    );
    expect(
      checkPendingFile(
        file({ kind: "document", name: "app.exe", mimeType: "application/x-msdownload" }),
      ),
    ).toMatch(/isn't a supported file type/);
  });
});
