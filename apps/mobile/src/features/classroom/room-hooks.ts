import { useLocalParticipantPermissions, useRoomContext, useRoomInfo } from "@livekit/react-native";
import { RoomEvent } from "livekit-client";
import { useEffect, useMemo, useState } from "react";

// LiveKit's TrackSource proto values in participant permissions.
const SOURCE = { camera: 1, microphone: 2 } as const;

/** Re-renders when any of these room events fires (participant attributes, recording, …). */
export function useRoomRevision(events: RoomEvent[]): number {
  const room = useRoomContext();
  const [revision, setRevision] = useState(0);
  const key = events.join(",");
  useEffect(() => {
    const bump = () => setRevision((r) => r + 1);
    for (const event of events) room.on(event, bump);
    return () => {
      for (const event of events) room.off(event, bump);
    };
    // `events` is compared by its joined key.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room, key]);
  return revision;
}

/** The spotlighted participant's identity, from room metadata the server sets. */
export function useSpotlight(): string | null {
  const { metadata } = useRoomInfo();
  return useMemo(() => {
    try {
      const parsed = metadata ? (JSON.parse(metadata) as { spotlight?: unknown }) : null;
      return typeof parsed?.spotlight === "string" ? parsed.spotlight : null;
    } catch {
      return null;
    }
  }, [metadata]);
}

export function useIsRecording(): boolean {
  const room = useRoomContext();
  useRoomRevision([RoomEvent.RecordingStatusChanged]);
  return room.isRecording;
}

/**
 * What LiveKit currently lets this participant publish. Hosts can change it during the class, so
 * this follows the live permissions rather than the join-time ones.
 */
export function useAllowedSources(): { camera: boolean; microphone: boolean } {
  const permissions = useLocalParticipantPermissions();
  const sources = permissions?.canPublishSources ?? [];
  return {
    camera: !!permissions?.canPublish && sources.includes(SOURCE.camera),
    microphone: !!permissions?.canPublish && sources.includes(SOURCE.microphone),
  };
}
