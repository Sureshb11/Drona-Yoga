import type {
  ClassroomLimit,
  ClassroomMode,
  ClassroomPermissions,
  ClassroomRole,
  EntitlementKey,
} from "@repo/contracts";

/**
 * The classroom permission matrix (BUSINESS-RULES.md §4). Pure functions: the classroom service
 * feeds them server-side facts (mode, role, entitlements, host decisions, recording state) and
 * turns the result into LiveKit token grants. Nothing here trusts client input.
 */

/** The entitlement a student needs for each mode's full experience. */
export const MODE_ENTITLEMENT: Record<ClassroomMode, EntitlementKey> = {
  regular: "live.base",
  interactive: "classroom.interactive",
  premium: "classroom.premium",
};

/** What a role gets in a mode before entitlements, host decisions or recording consent apply. */
export function modePermissions(mode: ClassroomMode, role: ClassroomRole): ClassroomPermissions {
  const host = role === "host";
  const interactive = mode !== "regular";
  return {
    mode,
    role,
    canPublishCamera: host || interactive,
    canPublishMicrophone: host || interactive,
    // Premium students share their screen only when a host allows it (see resolveStudentAccess).
    canScreenShare: host,
    canRaiseHand: !host,
    canChat: true,
    layouts: interactive ? ["speaker", "gallery"] : ["speaker"],
    canModerate: host,
    canUseAdvancedControls: host && mode === "premium",
    canRecord: host && mode === "premium",
    maxVideoQuality: mode === "premium" ? "1080p" : "720p",
  };
}

/** Host decisions about one student in one class (class_participant_controls). */
export interface ParticipantControls {
  cameraAllowed: boolean;
  microphoneAllowed: boolean;
  screenShareAllowed: boolean;
}

export const DEFAULT_CONTROLS: ParticipantControls = {
  cameraAllowed: true,
  microphoneAllowed: true,
  screenShareAllowed: false,
};

export type StudentAccess =
  | { allowed: true; permissions: ClassroomPermissions; limitedBy: ClassroomLimit | null }
  | { allowed: false; reason: "SUBSCRIPTION_REQUIRED" | "ADDON_REQUIRED" };

/**
 * A student's permissions in a class, from what the server knows about them.
 * - No `live.base` → refused (SUBSCRIPTION_REQUIRED).
 * - Interactive class without the add-on → watch-only, Regular permissions (D-04 default).
 * - Premium class without the Premium add-on → refused (ADDON_REQUIRED). Premium implies Interactive.
 * - Host decisions only ever take permissions away, except screen share in Premium, which a host grants.
 * - While a recording runs, a student who hasn't consented doesn't publish (they can't be recorded).
 */
export function resolveStudentAccess(input: {
  mode: ClassroomMode;
  entitlements: ReadonlySet<EntitlementKey>;
  controls?: ParticipantControls | null;
  recording?: { active: boolean; consented: boolean };
}): StudentAccess {
  const { mode, entitlements } = input;
  if (!entitlements.has("live.base")) return { allowed: false, reason: "SUBSCRIPTION_REQUIRED" };

  let permissions: ClassroomPermissions;
  let limitedBy: ClassroomLimit | null = null;
  if (entitlements.has(MODE_ENTITLEMENT[mode])) {
    permissions = modePermissions(mode, "student");
  } else if (mode === "interactive") {
    permissions = modePermissions("regular", "student");
    limitedBy = "ADDON_REQUIRED";
  } else {
    return { allowed: false, reason: "ADDON_REQUIRED" };
  }

  const controls = input.controls ?? DEFAULT_CONTROLS;
  const restricted = {
    ...permissions,
    canPublishCamera: permissions.canPublishCamera && controls.cameraAllowed,
    canPublishMicrophone: permissions.canPublishMicrophone && controls.microphoneAllowed,
    canScreenShare: permissions.mode === "premium" && controls.screenShareAllowed,
  };
  const publishedBefore = permissions.canPublishCamera || permissions.canPublishMicrophone;
  if (
    !limitedBy &&
    publishedBefore &&
    (!restricted.canPublishCamera || !restricted.canPublishMicrophone)
  ) {
    limitedBy = "HOST_RESTRICTED";
  }
  permissions = restricted;

  if (input.recording?.active && !input.recording.consented) {
    const couldPublish =
      permissions.canPublishCamera ||
      permissions.canPublishMicrophone ||
      permissions.canScreenShare;
    permissions = {
      ...permissions,
      canPublishCamera: false,
      canPublishMicrophone: false,
      canScreenShare: false,
    };
    if (couldPublish) limitedBy = "RECORDING_CONSENT";
  }
  return { allowed: true, permissions, limitedBy };
}

/** Host permissions; recording also needs recording storage to be configured. */
export function hostPermissions(
  mode: ClassroomMode,
  options: { recordingAvailable: boolean },
): ClassroomPermissions {
  const permissions = modePermissions(mode, "host");
  return { ...permissions, canRecord: permissions.canRecord && options.recordingAvailable };
}

export type TrackSourceName = "camera" | "microphone" | "screen_share" | "screen_share_audio";

/** The LiveKit publish grants a permission set allows (token claims and participant updates). */
export interface PublishGrants {
  canSubscribe: true;
  canPublish: boolean;
  canPublishData: boolean;
  canPublishSources: TrackSourceName[];
  /** Invisible to other participants and to recordings (a student watching without recording consent). */
  hidden: boolean;
}

export function publishGrants(
  permissions: ClassroomPermissions,
  options: { hidden?: boolean } = {},
): PublishGrants {
  const sources: TrackSourceName[] = [];
  if (permissions.canPublishCamera) sources.push("camera");
  if (permissions.canPublishMicrophone) sources.push("microphone");
  if (permissions.canScreenShare) sources.push("screen_share", "screen_share_audio");
  return {
    canSubscribe: true,
    canPublish: sources.length > 0,
    canPublishData: permissions.canChat,
    canPublishSources: sources,
    hidden: options.hidden ?? false,
  };
}
