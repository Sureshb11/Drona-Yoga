import { z } from "zod";
import { classroomModeSchema } from "../enums";

/** How a participant takes part in a live class. Instructors of the batch and admins host. */
export const CLASSROOM_ROLES = ["host", "student"] as const;
export const classroomRoleSchema = z.enum(CLASSROOM_ROLES);
export type ClassroomRole = z.infer<typeof classroomRoleSchema>;

export const CLASSROOM_LAYOUTS = ["speaker", "gallery"] as const;
export const classroomLayoutSchema = z.enum(CLASSROOM_LAYOUTS);
export type ClassroomLayout = z.infer<typeof classroomLayoutSchema>;

/**
 * What a participant may do in a live class. Computed by the server from mode, role and
 * entitlements (BUSINESS-RULES.md §4) and enforced through the LiveKit token grants it mints.
 * Clients render from this and never derive permissions themselves.
 */
export const classroomPermissionsSchema = z.object({
  /** The mode the participant experiences (an Interactive class watched without the add-on is "regular"). */
  mode: classroomModeSchema,
  role: classroomRoleSchema,
  canPublishCamera: z.boolean(),
  canPublishMicrophone: z.boolean(),
  canScreenShare: z.boolean(),
  canRaiseHand: z.boolean(),
  canChat: z.boolean(),
  layouts: z.array(classroomLayoutSchema).min(1),
  /** Mute, remove and readmit participants, lower hands, lock the room, end the class. */
  canModerate: z.boolean(),
  /** Premium host controls: mute everyone, spotlight, grant or revoke student devices and screen share. */
  canUseAdvancedControls: z.boolean(),
  canRecord: z.boolean(),
  maxVideoQuality: z.enum(["720p", "1080p"]),
});
export type ClassroomPermissions = z.infer<typeof classroomPermissionsSchema>;

/** Why a participant joins with fewer permissions than the class mode offers. */
export const CLASSROOM_LIMITS = ["ADDON_REQUIRED", "RECORDING_CONSENT", "HOST_RESTRICTED"] as const;
export const classroomLimitSchema = z.enum(CLASSROOM_LIMITS);
export type ClassroomLimit = z.infer<typeof classroomLimitSchema>;

/** Why a join is refused. Mirrors the API error returned by POST /classes/{id}/join. */
export const CLASSROOM_DENIALS = [
  "SUBSCRIPTION_REQUIRED",
  "NOT_ENROLLED",
  "ADDON_REQUIRED",
  "TOO_EARLY",
  "NOT_STARTED",
  "ENDED",
  "CANCELLED",
  "LOCKED",
  "REMOVED",
] as const;
export const classroomDenialSchema = z.enum(CLASSROOM_DENIALS);
export type ClassroomDenial = z.infer<typeof classroomDenialSchema>;

export const classroomAccessSchema = z.discriminatedUnion("allowed", [
  z.object({
    allowed: z.literal(true),
    permissions: classroomPermissionsSchema,
    /** Set when the viewer joins with reduced permissions, so the client can explain why. */
    limitedBy: classroomLimitSchema.nullable(),
  }),
  z.object({
    allowed: z.literal(false),
    reason: classroomDenialSchema,
    message: z.string(),
  }),
]);
export type ClassroomAccess = z.infer<typeof classroomAccessSchema>;
