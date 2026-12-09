import { ATTACHMENT_LIMITS, type AttachmentKind } from "@repo/contracts";

export interface DetectedFile {
  kind: AttachmentKind;
  mimeType: string;
}

const OOXML: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((b, i) => bytes[offset + i] === b);

/**
 * Identifies an upload from its bytes (and, for Office files and text, its extension). The
 * client's declared content type is ignored, so a renamed executable can't pass as a PDF.
 * Returns null for anything outside the allow-list in ATTACHMENT_LIMITS.
 */
export function detectFileType(bytes: Uint8Array, fileName: string): DetectedFile | null {
  const extension = fileName.toLowerCase().split(".").pop() ?? "";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return { kind: "image", mimeType: "image/jpeg" };
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return { kind: "image", mimeType: "image/png" };
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return { kind: "image", mimeType: "image/webp" };
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d]))
    return { kind: "document", mimeType: "application/pdf" };
  if (startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) && OOXML[extension])
    return { kind: "document", mimeType: OOXML[extension] };
  if (extension === "txt" && isPlainText(bytes))
    return { kind: "document", mimeType: "text/plain" };
  return null;
}

function isPlainText(bytes: Uint8Array): boolean {
  if (bytes.includes(0)) return false;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return true;
  } catch {
    return false;
  }
}

/** A display-safe file name: no path, no control characters, at most 200 characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  const cleaned = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleaned) return "file";
  if (cleaned.length <= 200) return cleaned;
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 && cleaned.length - dot <= 10 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 200 - ext.length) + ext;
}

export const isAllowedMime = (mime: string) =>
  (ATTACHMENT_LIMITS.imageTypes as readonly string[]).includes(mime) ||
  (ATTACHMENT_LIMITS.documentTypes as readonly string[]).includes(mime);
