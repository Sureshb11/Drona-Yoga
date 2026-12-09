import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";

type Params = { attachmentId: string };

/** RFC 6266 Content-Disposition with an ASCII fallback and the UTF-8 name. */
function contentDisposition(type: "inline" | "attachment", fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

/**
 * GET /api/v1/attachments/{attachmentId}: the file, for members who can read the group.
 * Images display inline; documents download. The type comes from the server's own detection,
 * never the uploader, and the sandbox CSP stops any file from running script on our origin.
 */
export const GET = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) => {
    const { attachment, bytes } = await ctx.core.groups.download(
      actorOf(ctx),
      uuidSchema.parse(params.attachmentId),
    );
    const disposition = attachment.kind === "image" ? "inline" : "attachment";
    // Copy into an ArrayBuffer-backed view (the storage layer may hand back a shared buffer).
    return new Response(new Uint8Array(bytes), {
      headers: {
        "content-type": attachment.mimeType,
        "content-length": String(bytes.byteLength),
        "content-disposition": contentDisposition(disposition, attachment.fileName),
        "x-content-type-options": "nosniff",
        "content-security-policy": "default-src 'none'; sandbox",
        "cache-control": "private, max-age=3600",
        "x-request-id": ctx.requestId,
      },
    });
  },
);
