import type { TrackReference, TrackReferenceOrPlaceholder } from "@livekit/react-native";
import type { ClassroomMode } from "@repo/contracts";
import { Track } from "livekit-client";

// Pure rules for laying out the room, kept apart from the native LiveKit views so they can be
// unit-tested. They only arrange what LiveKit already lets this participant see.

export function isTrackReference(t: TrackReferenceOrPlaceholder): t is TrackReference {
  return t.publication !== undefined;
}

/** Picks what is on stage: a screen share, then the spotlight, then the instructor. */
export function arrangeStage(
  tracks: TrackReferenceOrPlaceholder[],
  mode: ClassroomMode,
  spotlight: string | null,
) {
  // In Regular classes students never publish, so only instructors get a tile.
  const visible = tracks.filter(
    (t) =>
      mode !== "regular" ||
      t.participant.attributes.role === "host" ||
      (isTrackReference(t) && t.source === Track.Source.ScreenShare),
  );
  const screen = visible.find((t) => isTrackReference(t) && t.source === Track.Source.ScreenShare);
  const focus =
    screen ??
    visible.find(
      (t) => spotlight && t.participant.identity === spotlight && t.source === Track.Source.Camera,
    ) ??
    visible.find(
      (t) => t.participant.attributes.role === "host" && t.source === Track.Source.Camera,
    ) ??
    visible[0];
  return { focus, others: visible.filter((t) => t !== focus) };
}

/** Raised hands first (oldest first), then instructors, then by name. */
export function sortPeople<
  T extends { attributes: Record<string, string>; name?: string; identity: string },
>(people: T[]): T[] {
  return [...people].sort((a, b) => {
    const handA = a.attributes.hand || "";
    const handB = b.attributes.hand || "";
    if (handA && handB) return handA.localeCompare(handB);
    if (handA || handB) return handA ? -1 : 1;
    const hostA = a.attributes.role === "host" ? 0 : 1;
    const hostB = b.attributes.role === "host" ? 0 : 1;
    if (hostA !== hostB) return hostA - hostB;
    return (a.name || a.identity).localeCompare(b.name || b.identity);
  });
}

/**
 * For the speaker layout on a phone: lifts the viewer's own camera out of the strip so it can
 * float over the stage (picture in picture). Nothing changes when the viewer is on stage.
 */
export function splitSelf<T extends TrackReferenceOrPlaceholder>(others: T[]) {
  const self = others.find((t) => t.participant.isLocal && t.source === Track.Source.Camera);
  return { self, rest: self ? others.filter((t) => t !== self) : others };
}
