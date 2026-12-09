import { ATTACHMENT_LIMITS, type GroupAttachment } from "@repo/contracts";
import * as DocumentPicker from "expo-document-picker";
import { Directory, File, Paths } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { api } from "@/lib/api";

/** A file chosen on the device, waiting to be uploaded with the next message. */
export interface PendingFile {
  key: string;
  uri: string;
  name: string;
  mimeType: string;
  size: number | null;
  kind: "image" | "document";
}

let counter = 0;
const nextKey = () => `pending-${Date.now()}-${counter++}`;

/** Quick checks before uploading, so people learn early. The server re-checks type and size. */
export function checkPendingFile(file: PendingFile): string | null {
  if (file.size !== null && file.size > ATTACHMENT_LIMITS.maxBytes) {
    return `${file.name} is larger than 4 MB.`;
  }
  const allowed: readonly string[] =
    file.kind === "image" ? ATTACHMENT_LIMITS.imageTypes : ATTACHMENT_LIMITS.documentTypes;
  if (!allowed.includes(file.mimeType)) return `${file.name} isn't a supported file type.`;
  return null;
}

export async function pickImages(remaining: number): Promise<PendingFile[]> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsMultipleSelection: true,
    selectionLimit: remaining,
    quality: 0.7,
    // Converts HEIC and other camera formats to JPEG, which the server accepts.
    preferredAssetRepresentationMode:
      ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, remaining).map((asset, i) => ({
    key: nextKey(),
    uri: asset.uri,
    name: asset.fileName ?? `photo-${i + 1}.jpg`,
    mimeType: asset.mimeType ?? "image/jpeg",
    size: asset.fileSize ?? null,
    kind: "image",
  }));
}

export async function pickDocuments(remaining: number): Promise<PendingFile[]> {
  const result = await DocumentPicker.getDocumentAsync({
    type: [...ATTACHMENT_LIMITS.documentTypes],
    multiple: true,
    copyToCacheDirectory: true,
  });
  if (result.canceled) return [];
  return result.assets.slice(0, remaining).map((asset) => ({
    key: nextKey(),
    uri: asset.uri,
    name: asset.name,
    mimeType: asset.mimeType ?? "application/octet-stream",
    size: asset.size ?? null,
    kind: "document",
  }));
}

/** Uploads one file (multipart) and returns its attachment, to be sent with a message. */
export async function uploadPendingFile(batchId: string, file: PendingFile) {
  const form = new FormData();
  // React Native's FormData takes a { uri, name, type } descriptor for files.
  form.append("file", { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
  return api.groups.upload(batchId, form);
}

/**
 * Downloads a document with the session token into the cache and opens the system previewer.
 * Each attachment gets its own folder so different files with the same name never clash.
 */
export async function openDocument(attachment: GroupAttachment): Promise<void> {
  const folder = new Directory(Paths.cache, "attachments", attachment.id);
  if (!folder.exists) folder.create({ intermediates: true });
  const target = new File(folder, attachment.fileName);
  if (!target.exists) {
    await File.downloadFileAsync(api.resolveUrl(attachment.url), target, {
      headers: await api.authHeaders(),
    });
  }
  await File.preview(target, { title: attachment.fileName, mimeType: attachment.mimeType });
}
