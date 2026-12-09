import { z } from "zod";
import { errorCodeSchema } from "./errors";

/** Success envelope: `{ "data": T }`. */
export function dataEnvelope<T extends z.ZodType>(data: T) {
  return z.object({ data });
}

/** List envelope with cursor pagination: `{ "data": T[], "page": { "nextCursor": string | null } }`. */
export function listEnvelope<T extends z.ZodType>(item: T) {
  return z.object({
    data: z.array(item),
    page: z.object({ nextCursor: z.string().nullable() }),
  });
}

/** Error envelope returned for every non-2xx response. */
export const errorEnvelopeSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    requestId: z.string().optional(),
    /** Field-level validation issues, keyed by dotted path. */
    details: z.record(z.string(), z.unknown()).optional(),
  }),
});
export type ErrorEnvelope = z.infer<typeof errorEnvelopeSchema>;
