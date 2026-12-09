import type { TrackReferenceOrPlaceholder } from "@livekit/react-native";
import { DisconnectReason, Track } from "livekit-client";
import { arrangeStage, sortPeople, splitSelf } from "./arrange";
import { exitFor } from "./exits";

function ref(
  identity: string,
  role: "host" | "student",
  source: Track.Source = Track.Source.Camera,
  published = true,
): TrackReferenceOrPlaceholder {
  return {
    participant: { identity, attributes: { role } },
    source,
    publication: published ? {} : undefined,
  } as unknown as TrackReferenceOrPlaceholder;
}

describe("arrangeStage", () => {
  const host = ref("host", "host");
  const asha = ref("asha", "student");
  const ravi = ref("ravi", "student");

  it("puts the instructor on stage by default", () => {
    const { focus, others } = arrangeStage([asha, host, ravi], "interactive", null);
    expect(focus).toBe(host);
    expect(others).toEqual([asha, ravi]);
  });

  it("prefers a screen share, then the spotlight", () => {
    const screen = ref("host", "host", Track.Source.ScreenShare);
    expect(arrangeStage([host, asha, screen], "interactive", "asha").focus).toBe(screen);
    expect(arrangeStage([host, asha], "interactive", "asha").focus).toBe(asha);
  });

  it("shows only instructors in Regular classes", () => {
    const { focus, others } = arrangeStage([asha, host, ravi], "regular", null);
    expect(focus).toBe(host);
    expect(others).toEqual([]);
  });

  it("has nothing on stage before anyone visible joins", () => {
    expect(arrangeStage([asha], "regular", null).focus).toBeUndefined();
  });
});

describe("sortPeople", () => {
  it("lists raised hands first in the order they were raised, then instructors", () => {
    const people: { identity: string; name: string; attributes: Record<string, string> }[] = [
      { identity: "c", name: "Chitra", attributes: { role: "student" } },
      { identity: "h", name: "Teacher", attributes: { role: "host" } },
      {
        identity: "b",
        name: "Bala",
        attributes: { role: "student", hand: "2026-12-08T10:02:00Z" },
      },
      {
        identity: "a",
        name: "Asha",
        attributes: { role: "student", hand: "2026-12-08T10:01:00Z" },
      },
    ];
    expect(sortPeople(people).map((p) => p.identity)).toEqual(["a", "b", "h", "c"]);
  });
});

describe("exitFor", () => {
  it.each([
    [DisconnectReason.CLIENT_INITIATED, "left"],
    [DisconnectReason.ROOM_DELETED, "ended"],
    [DisconnectReason.PARTICIPANT_REMOVED, "removed"],
    [DisconnectReason.DUPLICATE_IDENTITY, "duplicate"],
    [DisconnectReason.SIGNAL_CLOSE, "connection_lost"],
    [undefined, "connection_lost"],
  ])("maps %s to %s", (reason, exit) => {
    expect(exitFor(reason)).toBe(exit);
  });
});

describe("splitSelf", () => {
  const mine = (source: Track.Source = Track.Source.Camera) =>
    ({
      participant: { identity: "me", isLocal: true, attributes: { role: "student" } },
      source,
      publication: {},
    }) as unknown as TrackReferenceOrPlaceholder;

  it("lifts the viewer's own camera out of the strip", () => {
    const me = mine();
    const asha = ref("asha", "student");
    expect(splitSelf([asha, me])).toEqual({ self: me, rest: [asha] });
  });

  it("leaves the strip alone without a local camera", () => {
    const asha = ref("asha", "student");
    const share = mine(Track.Source.ScreenShare);
    expect(splitSelf([asha, share])).toEqual({ self: undefined, rest: [asha, share] });
  });
});
