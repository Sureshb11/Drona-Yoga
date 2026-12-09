import type { ClassroomDenial } from "@repo/contracts";
import { DisconnectReason } from "livekit-client";

/** Why the live room closed, for the class screen to decide what comes next. */
export type RoomExitKind = "left" | "ended" | "removed" | "duplicate" | "connection_lost";

export const EXIT_COPY: Record<RoomExitKind, { title: string; text: string }> = {
  left: { title: "You left the class", text: "You can rejoin while it's live." },
  ended: { title: "This class has ended", text: "Attendance is recorded automatically." },
  removed: {
    title: "You were removed from this class",
    text: "Ask your instructor if this was a mistake.",
  },
  duplicate: {
    title: "You joined from another device",
    text: "This phone was disconnected. Rejoin here to move the class back.",
  },
  connection_lost: {
    title: "Connection lost",
    text: "We couldn't reconnect you. Check your internet connection and rejoin.",
  },
};

export const canRejoin = (exit: RoomExitKind) => exit !== "ended" && exit !== "removed";

/** Denials a purchase can fix: the app offers its plans screen (prices come from the server). */
export const UPGRADE: Partial<Record<ClassroomDenial, string>> = {
  SUBSCRIPTION_REQUIRED: "View plans",
  ADDON_REQUIRED: "View add-ons",
};

/** Maps LiveKit's disconnect reason to what the class screen does next. */
export function exitFor(reason: DisconnectReason | undefined): RoomExitKind {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return "left";
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return "ended";
    case DisconnectReason.PARTICIPANT_REMOVED:
      return "removed";
    case DisconnectReason.DUPLICATE_IDENTITY:
      return "duplicate";
    default:
      return "connection_lost";
  }
}
