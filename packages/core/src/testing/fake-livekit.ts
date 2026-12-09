import type { LiveKitGateway, LiveParticipant, LiveTrack } from "../classroom/livekit";
import type { PublishGrants } from "../classroom/permissions";

/**
 * In-memory stand-in for LiveKit Cloud's server API, for tests only. It records what the
 * classroom asked for; tokens and webhook signatures still go through the real SDK.
 */
export interface FakeRoom {
  name: string;
  metadata: string;
  maxParticipants: number;
  participants: Map<string, LiveParticipant & { grants: PublishGrants | null }>;
}

export function createFakeLiveKitGateway() {
  const rooms = new Map<string, FakeRoom>();
  const deleted: string[] = [];
  const removed: { room: string; identity: string }[] = [];
  const muted: { room: string; identity: string; trackSid: string }[] = [];
  const recordings = new Map<string, { room: string; filepath: string; stopped: boolean }>();
  let sid = 0;

  const gateway: LiveKitGateway = {
    async createRoom(input) {
      if (!rooms.has(input.name)) {
        rooms.set(input.name, {
          name: input.name,
          metadata: input.metadata,
          maxParticipants: input.maxParticipants,
          participants: new Map(),
        });
      }
    },
    async deleteRoom(name) {
      if (rooms.delete(name)) deleted.push(name);
    },
    async updateRoomMetadata(name, metadata) {
      const room = rooms.get(name);
      if (!room) throw Object.assign(new Error("room not found"), { code: "not_found" });
      room.metadata = metadata;
    },
    async listParticipants(name) {
      return [...(rooms.get(name)?.participants.values() ?? [])].map(strip);
    },
    async getParticipant(name, identity) {
      const p = rooms.get(name)?.participants.get(identity);
      return p ? strip(p) : null;
    },
    async updateParticipant(name, identity, update) {
      const p = rooms.get(name)?.participants.get(identity);
      if (!p) throw Object.assign(new Error("participant not found"), { code: "not_found" });
      if (update.attributes) Object.assign(p.attributes, update.attributes);
      if (update.grants) {
        p.grants = update.grants;
        // LiveKit unpublishes tracks whose source is no longer allowed.
        p.tracks = p.tracks.filter((t) =>
          update.grants!.canPublishSources.includes(t.source as never),
        );
      }
    },
    async removeParticipant(name, identity) {
      if (rooms.get(name)?.participants.delete(identity)) removed.push({ room: name, identity });
    },
    async muteTrack(name, identity, trackSid) {
      const track = rooms
        .get(name)
        ?.participants.get(identity)
        ?.tracks.find((t) => t.sid === trackSid);
      if (track) track.muted = true;
      muted.push({ room: name, identity, trackSid });
    },
    async startRecording(room, filepath) {
      const egressId = `EG_${++sid}`;
      recordings.set(egressId, { room, filepath, stopped: false });
      return { egressId };
    },
    async stopRecording(egressId) {
      const r = recordings.get(egressId);
      if (r) r.stopped = true;
    },
  };

  /** Simulates a client connecting with the grants from its token. */
  function connect(
    roomName: string,
    person: {
      identity: string;
      name: string;
      role: "host" | "student";
      grants: PublishGrants;
      tracks?: LiveTrack["source"][];
      joinedAt?: Date;
    },
  ) {
    const room = rooms.get(roomName);
    if (!room) throw new Error(`No room ${roomName}`);
    const participant = {
      identity: person.identity,
      sid: `PA_${++sid}`,
      name: person.name,
      joinedAt: person.joinedAt ?? new Date(),
      attributes: { role: person.role },
      tracks: (person.tracks ?? [])
        .filter((source) => person.grants.canPublishSources.includes(source as never))
        .map((source) => ({ sid: `TR_${++sid}`, source, muted: false })),
      isPerson: true,
      hidden: person.grants.hidden,
      grants: person.grants,
    };
    room.participants.set(person.identity, participant);
    return participant;
  }

  return { gateway, rooms, deleted, removed, muted, recordings, connect };
}

function strip(p: LiveParticipant & { grants: PublishGrants | null }): LiveParticipant {
  return {
    identity: p.identity,
    sid: p.sid,
    name: p.name,
    joinedAt: p.joinedAt,
    attributes: { ...p.attributes },
    tracks: p.tracks.map((t) => ({ ...t })),
    isPerson: p.isPerson,
    hidden: p.hidden,
  };
}

export type FakeLiveKit = ReturnType<typeof createFakeLiveKitGateway>;
