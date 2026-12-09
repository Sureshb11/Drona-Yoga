import { z } from "zod";
import { dataEnvelope } from "../envelope";

/** GET /api/v1/health: liveness probe. Contains no secrets or internal details. */
export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  version: z.string(),
  time: z.iso.datetime({ offset: true }),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const healthEnvelopeSchema = dataEnvelope(healthResponseSchema);

/** GET /api/v1/health/ready: the app can serve requests (configuration valid, database reachable). */
export const readinessResponseSchema = z.object({
  status: z.literal("ready"),
  version: z.string(),
  checks: z.object({ config: z.literal("ok"), database: z.literal("ok") }),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

export const readinessEnvelopeSchema = dataEnvelope(readinessResponseSchema);
