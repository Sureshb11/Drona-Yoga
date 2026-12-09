import { ATTACHMENT_LIMITS } from "@repo/contracts";
import { AppError } from "@repo/core";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { batchId: string };

/** Room for multipart boundaries and headers around the largest allowed file. */
const MAX_REQUEST_BYTES = ATTACHMENT_LIMITS.maxBytes + 64 * 1024;

/**
 * POST /api/v1/batches/{batchId}/attachments (multipart/form-data, field "file"): upload one
 * image or document. The core checks membership, rate limits, size and the real file type; the
 * returned id is then sent with POST /messages.
 */
export const POST = apiRoute<undefined, undefined, Params>(
  { auth: "session" },
  async (ctx, params) => {
    const batchId = uuidSchema.parse(params.batchId);
    const length = Number(ctx.request.headers.get("content-length"));
    if (!Number.isFinite(length) || length <= 0) {
      throw new AppError("VALIDATION_FAILED", "Send the file as multipart/form-data.");
    }
    if (length > MAX_REQUEST_BYTES) {
      throw new AppError("VALIDATION_FAILED", "Files can be at most 4 MB.");
    }
    if (!ctx.request.headers.get("content-type")?.startsWith("multipart/form-data")) {
      throw new AppError("VALIDATION_FAILED", "Send the file as multipart/form-data.");
    }
    let file: FormDataEntryValue | null;
    try {
      file = (await ctx.request.formData()).get("file");
    } catch {
      throw new AppError("VALIDATION_FAILED", "The upload could not be read.");
    }
    if (!(file instanceof File)) {
      throw new AppError("VALIDATION_FAILED", 'Attach a file in the "file" field.');
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    return jsonData(
      await ctx.core.groups.upload(actorOf(ctx), batchId, { name: file.name, bytes }, ctx.meta),
      ctx.requestId,
      201,
    );
  },
);
