import { recordingConsentRequestSchema } from "@repo/contracts";
import { uuidSchema } from "@repo/validation";
import { actorOf, apiRoute } from "@/server/api";
import { jsonData } from "@/server/http";

type Params = { classId: string };

/** PUT /api/v1/classes/{classId}/recording-consent: agree (or not) to be recorded in a Premium class. */
export const PUT = apiRoute<typeof recordingConsentRequestSchema, undefined, Params>(
  { auth: ["classes.join"], body: recordingConsentRequestSchema },
  async (ctx, params) =>
    jsonData(
      await ctx.core.classroom.setRecordingConsent(
        actorOf(ctx),
        uuidSchema.parse(params.classId),
        ctx.body,
        ctx.meta,
      ),
      ctx.requestId,
    ),
);
