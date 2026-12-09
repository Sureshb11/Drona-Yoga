import {
  AccessToken,
  EgressClient,
  EgressStatus,
  EncodedFileOutput,
  EncodedFileType,
  RoomServiceClient,
  S3Upload,
  TrackSource,
  WebhookReceiver,
  type EgressInfo,
  type ParticipantInfo,
} from "livekit-server-sdk";
import type { PublishGrants, TrackSourceName } from "./permissions";

/**
 * Everything the classroom needs from LiveKit, behind one interface. Token signing and webhook
 * verification are local cryptography (`createLiveKitCredentials`); room, participant and
 * recording calls go to LiveKit Cloud (`LiveKitGateway`). The real gateway is
 * `createLiveKitGateway`; tests pass an in-memory gateway and real credentials.
 */

/** S3-compatible private bucket (Cloudflare R2, S3) that LiveKit Egress writes recordings to. */
export interface RecordingStorageConfig {
  endpoint: string;
  bucket: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface LiveKitConfig {
  /** wss://<project>.livekit.cloud */
  url: string;
  apiKey: string;
  apiSecret: string;
  /** Recording is off without it. */
  recording?: RecordingStorageConfig | null;
}

export interface LiveTrack {
  sid: string;
  source: TrackSourceName | "unknown";
  muted: boolean;
}

export interface LiveParticipant {
  identity: string;
  sid: string;
  name: string;
  joinedAt: Date;
  attributes: Record<string, string>;
  tracks: LiveTrack[];
  /** Egress recorders and other non-person participants. */
  isPerson: boolean;
  /** Invisible to others (joined with a hidden grant). */
  hidden: boolean;
}

export interface LiveKitGateway {
  /** Creates the room, or does nothing if it exists. */
  createRoom(input: {
    name: string;
    emptyTimeoutSeconds: number;
    departureTimeoutSeconds: number;
    maxParticipants: number;
    metadata: string;
  }): Promise<void>;
  /** Disconnects everyone and closes the room. Does nothing if it's already gone. */
  deleteRoom(name: string): Promise<void>;
  updateRoomMetadata(name: string, metadata: string): Promise<void>;
  /** Empty when the room doesn't exist. */
  listParticipants(room: string): Promise<LiveParticipant[]>;
  getParticipant(room: string, identity: string): Promise<LiveParticipant | null>;
  /** Replaces a connected participant's publish grants and/or merges attributes. */
  updateParticipant(
    room: string,
    identity: string,
    update: { grants?: PublishGrants; attributes?: Record<string, string> },
  ): Promise<void>;
  removeParticipant(room: string, identity: string): Promise<void>;
  muteTrack(room: string, identity: string, trackSid: string): Promise<void>;
  /** Room-composite recording to `filepath` in the recordings bucket. */
  startRecording(room: string, filepath: string): Promise<{ egressId: string }>;
  stopRecording(egressId: string): Promise<void>;
}

export interface ClassTokenInput {
  room: string;
  identity: string;
  name: string;
  ttlSeconds: number;
  grants: PublishGrants;
  /** Read-only for the participant (canUpdateOwnMetadata is never granted). */
  attributes: Record<string, string>;
}

/** Normalised LiveKit webhook event (only the fields the classroom uses). */
export interface LiveKitEvent {
  id: string;
  event: string;
  createdAt: Date;
  roomName: string | null;
  participant: {
    identity: string;
    sid: string;
    joinedAt: Date | null;
    isPerson: boolean;
  } | null;
  egress: {
    egressId: string;
    roomName: string;
    status: "starting" | "active" | "ending" | "complete" | "failed" | "aborted" | "limit_reached";
    startedAt: Date | null;
    endedAt: Date | null;
    error: string | null;
    durationSeconds: number | null;
    sizeBytes: number | null;
  } | null;
}

export class WebhookVerificationError extends Error {}

const SOURCE_TO_PROTO: Record<TrackSourceName, TrackSource> = {
  camera: TrackSource.CAMERA,
  microphone: TrackSource.MICROPHONE,
  screen_share: TrackSource.SCREEN_SHARE,
  screen_share_audio: TrackSource.SCREEN_SHARE_AUDIO,
};

function sourceName(source: TrackSource): LiveTrack["source"] {
  switch (source) {
    case TrackSource.CAMERA:
      return "camera";
    case TrackSource.MICROPHONE:
      return "microphone";
    case TrackSource.SCREEN_SHARE:
      return "screen_share";
    case TrackSource.SCREEN_SHARE_AUDIO:
      return "screen_share_audio";
    default:
      return "unknown";
  }
}

const seconds = (value: bigint | number | undefined | null): Date | null => {
  const n = Number(value ?? 0);
  return n > 0 ? new Date(n * 1000) : null;
};
const nanos = (value: bigint | number | undefined | null): Date | null => {
  const n = Number(value ?? 0);
  return n > 0 ? new Date(Math.floor(n / 1_000_000)) : null;
};

/** Token minting and webhook verification. Local crypto only; no network. */
export function createLiveKitCredentials(config: Pick<LiveKitConfig, "apiKey" | "apiSecret">) {
  const receiver = new WebhookReceiver(config.apiKey, config.apiSecret);
  return {
    /** A join token for one room, with only the grants given. Never room admin or recorder. */
    async mintToken(input: ClassTokenInput): Promise<string> {
      const token = new AccessToken(config.apiKey, config.apiSecret, {
        identity: input.identity,
        name: input.name,
        ttl: input.ttlSeconds,
        attributes: input.attributes,
      });
      token.addGrant({
        room: input.room,
        roomJoin: true,
        canSubscribe: input.grants.canSubscribe,
        canPublish: input.grants.canPublish,
        canPublishData: input.grants.canPublishData,
        canPublishSources: input.grants.canPublishSources.map((s) => SOURCE_TO_PROTO[s]),
        canUpdateOwnMetadata: false,
        roomAdmin: false,
        roomRecord: false,
        roomCreate: false,
        roomList: false,
        hidden: input.grants.hidden,
        recorder: false,
      });
      return token.toJwt();
    },

    /**
     * Verifies a webhook delivery: the Authorization header must be a JWT signed with our API
     * secret whose sha256 claim matches the raw body. Throws WebhookVerificationError otherwise.
     */
    async verifyWebhook(body: string, authorization: string | null): Promise<LiveKitEvent> {
      let event;
      try {
        event = await receiver.receive(body, authorization ?? undefined);
      } catch (cause) {
        throw new WebhookVerificationError("Invalid LiveKit webhook signature.", { cause });
      }
      return normaliseEvent(event);
    },
  };
}

export type LiveKitCredentials = ReturnType<typeof createLiveKitCredentials>;

function normaliseEvent(event: {
  id: string;
  event: string;
  createdAt: bigint;
  room?: { name: string };
  participant?: ParticipantInfo;
  egressInfo?: EgressInfo;
}): LiveKitEvent {
  const participant = event.participant;
  const egress = event.egressInfo;
  const file = egress?.fileResults[0];
  return {
    id: event.id,
    event: event.event,
    createdAt: seconds(event.createdAt) ?? new Date(),
    roomName: event.room?.name || egress?.roomName || null,
    participant: participant
      ? {
          identity: participant.identity,
          sid: participant.sid,
          joinedAt: seconds(participant.joinedAt),
          isPerson: participant.kind === 0, // ParticipantInfo_Kind.STANDARD
        }
      : null,
    egress: egress
      ? {
          egressId: egress.egressId,
          roomName: egress.roomName,
          status: egressStatus(egress.status),
          startedAt: nanos(egress.startedAt),
          endedAt: nanos(egress.endedAt),
          error: egress.error || null,
          durationSeconds: file ? Math.round(Number(file.duration) / 1e9) : null,
          sizeBytes: file ? Number(file.size) : null,
        }
      : null,
  };
}

function egressStatus(status: EgressStatus): NonNullable<LiveKitEvent["egress"]>["status"] {
  switch (status) {
    case EgressStatus.EGRESS_STARTING:
      return "starting";
    case EgressStatus.EGRESS_ACTIVE:
      return "active";
    case EgressStatus.EGRESS_ENDING:
      return "ending";
    case EgressStatus.EGRESS_COMPLETE:
      return "complete";
    case EgressStatus.EGRESS_LIMIT_REACHED:
      return "limit_reached";
    case EgressStatus.EGRESS_ABORTED:
      return "aborted";
    default:
      return "failed";
  }
}

function toParticipant(info: ParticipantInfo): LiveParticipant {
  return {
    identity: info.identity,
    sid: info.sid,
    name: info.name,
    joinedAt: seconds(info.joinedAt) ?? new Date(),
    attributes: { ...info.attributes },
    tracks: info.tracks.map((t) => ({ sid: t.sid, source: sourceName(t.source), muted: t.muted })),
    isPerson: info.kind === 0,
    hidden: info.permission?.hidden ?? false,
  };
}

function isNotFound(error: unknown): boolean {
  const e = error as { code?: string; status?: number } | null;
  return e?.code === "not_found" || e?.status === 404;
}

/** The real gateway: LiveKit Cloud's server APIs, authenticated with the API key and secret. */
export function createLiveKitGateway(config: LiveKitConfig): LiveKitGateway {
  const rooms = new RoomServiceClient(config.url, config.apiKey, config.apiSecret);
  const egress = new EgressClient(config.url, config.apiKey, config.apiSecret);
  return {
    async createRoom(input) {
      await rooms.createRoom({
        name: input.name,
        emptyTimeout: input.emptyTimeoutSeconds,
        departureTimeout: input.departureTimeoutSeconds,
        maxParticipants: input.maxParticipants,
        metadata: input.metadata,
      });
    },
    async deleteRoom(name) {
      try {
        await rooms.deleteRoom(name);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
    async updateRoomMetadata(name, metadata) {
      await rooms.updateRoomMetadata(name, metadata);
    },
    async listParticipants(room) {
      try {
        return (await rooms.listParticipants(room)).map(toParticipant);
      } catch (error) {
        if (isNotFound(error)) return [];
        throw error;
      }
    },
    async getParticipant(room, identity) {
      try {
        return toParticipant(await rooms.getParticipant(room, identity));
      } catch (error) {
        if (isNotFound(error)) return null;
        throw error;
      }
    },
    async updateParticipant(room, identity, update) {
      await rooms.updateParticipant(room, identity, {
        ...(update.attributes && { attributes: update.attributes }),
        ...(update.grants && {
          permission: {
            canSubscribe: update.grants.canSubscribe,
            canPublish: update.grants.canPublish,
            canPublishData: update.grants.canPublishData,
            canPublishSources: update.grants.canPublishSources.map((s) => SOURCE_TO_PROTO[s]),
            canUpdateMetadata: false,
            hidden: update.grants.hidden,
          },
        }),
      });
    },
    async removeParticipant(room, identity) {
      try {
        await rooms.removeParticipant(room, identity);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
    async muteTrack(room, identity, trackSid) {
      await rooms.mutePublishedTrack(room, identity, trackSid, true);
    },
    async startRecording(room, filepath) {
      const storage = config.recording;
      if (!storage) throw new Error("Recording storage is not configured.");
      const output = new EncodedFileOutput({
        fileType: EncodedFileType.MP4,
        filepath,
        output: {
          case: "s3",
          value: new S3Upload({
            accessKey: storage.accessKeyId,
            secret: storage.secretAccessKey,
            region: storage.region,
            endpoint: storage.endpoint,
            bucket: storage.bucket,
            forcePathStyle: true,
          }),
        },
      });
      const info = await egress.startRoomCompositeEgress(room, output, { layout: "speaker" });
      return { egressId: info.egressId };
    },
    async stopRecording(egressId) {
      try {
        await egress.stopEgress(egressId);
      } catch (error) {
        if (!isNotFound(error)) throw error;
      }
    },
  };
}
