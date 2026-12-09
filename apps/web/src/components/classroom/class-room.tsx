"use client";

import "@livekit/components-styles";
import "./classroom.css";
import {
  CarouselLayout,
  ConnectionQualityIndicator,
  FocusLayout,
  FocusLayoutContainer,
  GridLayout,
  LiveKitRoom,
  MediaDeviceMenu,
  ParticipantName,
  ParticipantTile,
  RoomAudioRenderer,
  StartAudio,
  TrackMutedIndicator,
  VideoTrack,
  isTrackReference,
  useChat,
  useConnectionState,
  useEnsureParticipant,
  useIsRecording,
  useLocalParticipant,
  useLocalParticipantPermissions,
  useMaybeTrackRefContext,
  useParticipantAttribute,
  useParticipants,
  useRoomContext,
  useRoomInfo,
  useTrackToggle,
  useTracks,
} from "@livekit/components-react";
import {
  ConnectionState,
  DisconnectReason,
  Room,
  ScreenSharePresets,
  Track,
  VideoPresets,
  type MediaDeviceFailure,
  type Participant,
} from "livekit-client";
import {
  Circle,
  Hand,
  LayoutGrid,
  Lock,
  LockOpen,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PhoneOff,
  Presentation,
  Settings2,
  Users,
  Video,
  VideoOff,
  WifiOff,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ClassDetail, ClassJoin, ClassroomLayout } from "@repo/contracts";
import { toFormFailure } from "@/components/forms/api-error";
import { ModeBadge } from "@/components/common/mode-badge";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Why the room closed, for the parent to decide what comes next. */
export type RoomExit =
  | { kind: "left" }
  | { kind: "ended" }
  | { kind: "removed" }
  | { kind: "duplicate" }
  | { kind: "connection_lost" };

// LiveKit’s TrackSource proto values in participant permissions.
const SOURCE = { camera: 1, microphone: 2, screen_share: 3 } as const;

function exitFor(reason: DisconnectReason | undefined): RoomExit {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
      return { kind: "left" };
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.ROOM_CLOSED:
      return { kind: "ended" };
    case DisconnectReason.PARTICIPANT_REMOVED:
      return { kind: "removed" };
    case DisconnectReason.DUPLICATE_IDENTITY:
      return { kind: "duplicate" };
    default:
      return { kind: "connection_lost" };
  }
}

function deviceMessage(failure: MediaDeviceFailure | undefined, kind?: MediaDeviceKind) {
  const device =
    kind === "audioinput"
      ? "microphone"
      : kind === "videoinput"
        ? "camera"
        : "camera or microphone";
  switch (failure) {
    case "PermissionDenied":
      return `Your browser blocked the ${device}. Allow it in the site settings, then try again.`;
    case "NotFound":
      return `No ${device} was found.`;
    case "DeviceInUse":
      return `Another app is using your ${device}.`;
    default:
      return `We couldn’t start your ${device}.`;
  }
}

/**
 * The live room. Connects with the server-minted token; everything the participant can publish
 * is enforced by LiveKit from that token (and live permission updates), not by this UI.
 */
export function ClassRoom({
  join,
  devices,
  onExit,
}: {
  join: ClassJoin;
  devices: { camera: boolean; microphone: boolean };
  onExit: (exit: RoomExit) => void;
}) {
  const quality =
    join.permissions.maxVideoQuality === "1080p" ? VideoPresets.h1080 : VideoPresets.h720;
  const room = useMemo(
    () =>
      new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: quality.resolution },
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          screenShareEncoding: ScreenSharePresets.h1080fps15.encoding,
        },
      }),
    // A new token means a new connection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [join.token],
  );
  const [deviceError, setDeviceError] = useState<string | null>(null);

  return (
    <LiveKitRoom
      room={room}
      serverUrl={join.serverUrl}
      token={join.token}
      connect
      audio={devices.microphone && join.permissions.canPublishMicrophone}
      video={devices.camera && join.permissions.canPublishCamera}
      onDisconnected={(reason) => onExit(exitFor(reason))}
      onMediaDeviceFailure={(failure, kind) => setDeviceError(deviceMessage(failure, kind))}
      data-lk-theme="default"
      className="classroom flex h-dvh flex-col"
    >
      <Stage
        join={join}
        deviceError={deviceError}
        onDismissDeviceError={() => setDeviceError(null)}
      />
      <RoomAudioRenderer />
    </LiveKitRoom>
  );
}

type Panel = "chat" | "people" | null;

function useSpotlight(): string | null {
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

function Stage({
  join,
  deviceError,
  onDismissDeviceError,
}: {
  join: ClassJoin;
  deviceError: string | null;
  onDismissDeviceError: () => void;
}) {
  const p = join.permissions;
  const host = p.role === "host";
  const [layout, setLayout] = useState<ClassroomLayout>(
    p.layouts.includes("gallery") && host ? "gallery" : "speaker",
  );
  const [panel, setPanel] = useState<Panel>(null);
  const [detail, setDetail] = useState<ClassDetail>(join.class);
  const connection = useConnectionState();
  const recording = useIsRecording();
  const spotlight = useSpotlight();
  const participants = useParticipants();

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );
  // In Regular classes students never publish, so only instructors get a tile.
  const visible = tracks.filter(
    (t) =>
      p.mode !== "regular" ||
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
  const others = visible.filter((t) => t !== focus);

  return (
    <>
      <header className="flex flex-wrap items-center gap-3 border-b border-background/10 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-heading text-lg">{detail.title}</h1>
          <p className="truncate text-sm text-background/70">{detail.batch.name}</p>
        </div>
        <ModeBadge mode={detail.mode} />
        {recording && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-destructive px-2.5 py-1 text-xs font-medium text-destructive-foreground">
            <Circle aria-hidden="true" className="size-2.5 fill-current" />
            Recording
          </span>
        )}
        {detail.locked && (
          <span className="inline-flex items-center gap-1 text-xs text-background/80">
            <Lock aria-hidden="true" className="size-3.5" /> Locked
          </span>
        )}
        <Timer startedAt={detail.startedAt} endsAt={detail.endsAt} />
        <LocalQuality />
        <span className="inline-flex items-center gap-1 text-sm text-background/80">
          <Users aria-hidden="true" className="size-4" />
          <span className="sr-only">Participants:</span> {participants.length}
        </span>
      </header>

      {connection === ConnectionState.Reconnecting && (
        <Banner tone="warning" icon={<WifiOff aria-hidden="true" className="size-4" />}>
          Connection lost. Reconnecting…
        </Banner>
      )}
      {deviceError && (
        <Banner tone="danger" onDismiss={onDismissDeviceError}>
          {deviceError}
        </Banner>
      )}
      <LimitBanner join={join} recording={recording} />

      <div className="flex min-h-0 flex-1">
        <main id="main-content" className="min-w-0 flex-1 p-3" aria-label="Class video">
          {connection === ConnectionState.Connecting ? (
            <div className="grid h-full place-items-center text-background/70">
              Connecting to the class…
            </div>
          ) : visible.length === 0 ? (
            <div className="grid h-full place-items-center text-background/70">
              Waiting for the instructor’s video…
            </div>
          ) : layout === "gallery" ? (
            <GridLayout tracks={visible}>
              <Tile />
            </GridLayout>
          ) : (
            <FocusLayoutContainer className="h-full">
              {others.length > 0 && (
                <CarouselLayout tracks={others}>
                  <Tile />
                </CarouselLayout>
              )}
              {focus && <FocusLayout trackRef={focus} />}
            </FocusLayoutContainer>
          )}
        </main>
        {panel && (
          <aside
            className="flex w-80 shrink-0 flex-col border-l border-background/10 bg-background text-foreground"
            aria-label={panel === "chat" ? "Class chat" : "People"}
          >
            {panel === "chat" ? (
              <ChatPanel enabled={p.canChat} />
            ) : (
              <PeoplePanel join={join} detail={detail} onDetail={setDetail} spotlight={spotlight} />
            )}
          </aside>
        )}
      </div>

      <ControlBar
        join={join}
        detail={detail}
        layout={layout}
        onLayout={setLayout}
        panel={panel}
        onPanel={setPanel}
        onDetail={setDetail}
      />
      <StartAudio
        label="Turn on class audio"
        className="fixed inset-x-0 bottom-24 mx-auto w-max rounded-md bg-primary px-4 py-2 text-primary-foreground"
      />
    </>
  );
}

/** One participant tile: video (or initials), name, mic state, network quality and raised hand. */
function Tile() {
  return (
    <ParticipantTile>
      <TileBody />
    </ParticipantTile>
  );
}

function TileBody() {
  const trackRef = useMaybeTrackRefContext();
  const participant = useEnsureParticipant();
  const hand = useParticipantAttribute("hand", { participant });
  const hasVideo =
    !!trackRef &&
    isTrackReference(trackRef) &&
    trackRef.publication &&
    !trackRef.publication.isMuted;
  return (
    <>
      {hasVideo && isTrackReference(trackRef) ? (
        <VideoTrack trackRef={trackRef} />
      ) : (
        <div className="grid h-full place-items-center">
          <span className="grid size-16 place-items-center rounded-full bg-background/15 text-xl font-medium">
            {initials(participant.name || "?")}
          </span>
        </div>
      )}
      <div className="lk-participant-metadata">
        <div className="lk-participant-metadata-item">
          {trackRef?.source !== Track.Source.ScreenShare && (
            <TrackMutedIndicator
              trackRef={{ participant, source: Track.Source.Microphone }}
              show="muted"
            />
          )}
          <ParticipantName />
          {participant.attributes.role === "host" && (
            <span className="ml-1 text-xs opacity-80">· Instructor</span>
          )}
          {hand && (
            <span className="ml-1 inline-flex items-center text-warning" title="Hand raised">
              <Hand aria-hidden="true" className="size-3.5" />
              <span className="sr-only">Hand raised</span>
            </span>
          )}
        </div>
        <ConnectionQualityIndicator className="lk-participant-metadata-item" />
      </div>
    </>
  );
}

function LocalQuality() {
  const { localParticipant } = useLocalParticipant();
  return (
    <span className="inline-flex items-center gap-1 text-sm text-background/80">
      <span className="sr-only">Your connection:</span>
      <ConnectionQualityIndicator participant={localParticipant} />
    </span>
  );
}

function Timer({ startedAt, endsAt }: { startedAt: string | null; endsAt: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const fmt = (ms: number) => {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
  };
  const elapsed = startedAt ? now - new Date(startedAt).getTime() : 0;
  const remaining = new Date(endsAt).getTime() - now;
  return (
    <span className="text-sm tabular-nums text-background/80" aria-live="off">
      <span className="sr-only">Elapsed </span>
      {fmt(elapsed)}
      <span className="text-background/50">
        {" · "}
        {remaining > 0 ? `${fmt(remaining)} left` : "over time"}
      </span>
    </span>
  );
}

function Banner({
  tone,
  icon,
  children,
  onDismiss,
}: {
  tone: "warning" | "danger" | "info";
  icon?: ReactNode;
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-center gap-2 px-4 py-2 text-sm",
        tone === "warning" && "bg-warning text-warning-foreground",
        tone === "danger" && "bg-destructive text-destructive-foreground",
        tone === "info" && "bg-info text-info-foreground",
      )}
    >
      {icon}
      <span className="flex-1">{children}</span>
      {onDismiss && (
        <button type="button" className="underline" onClick={onDismiss}>
          Dismiss
        </button>
      )}
    </div>
  );
}

function LimitBanner({ join, recording }: { join: ClassJoin; recording: boolean }) {
  switch (join.limitedBy) {
    case "ADDON_REQUIRED":
      return (
        <Banner tone="info">
          You’re watching this Interactive class. Add Interactive to turn on your camera and
          microphone.{" "}
          <Link href="/student/plans/add-ons" className="underline">
            See add-ons
          </Link>
        </Banner>
      );
    case "RECORDING_CONSENT":
      return recording ? (
        <Banner tone="info">
          This class is being recorded. You’re watching privately: others can’t see you and you
          aren’t recorded.
        </Banner>
      ) : null;
    case "HOST_RESTRICTED":
      return (
        <Banner tone="info">
          The instructor has turned off some of your devices for this class.
        </Banner>
      );
    default:
      return null;
  }
}

function useAllowedSources() {
  const permissions = useLocalParticipantPermissions();
  const sources = permissions?.canPublishSources ?? [];
  return {
    camera: !!permissions?.canPublish && sources.includes(SOURCE.camera),
    microphone: !!permissions?.canPublish && sources.includes(SOURCE.microphone),
    screen: !!permissions?.canPublish && sources.includes(SOURCE.screen_share),
  };
}

function DeviceToggle({
  source,
  label,
  on,
  off,
}: {
  source: Track.Source.Camera | Track.Source.Microphone | Track.Source.ScreenShare;
  label: string;
  on: ReactNode;
  off: ReactNode;
}) {
  const { enabled, pending, toggle } = useTrackToggle({ source });
  return (
    <Button
      type="button"
      size="icon-lg"
      variant={enabled ? "secondary" : "outline"}
      className={cn(
        !enabled && "border-background/30 bg-transparent text-background hover:bg-background/10",
      )}
      aria-pressed={enabled}
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() => void toggle()}
    >
      {enabled ? on : off}
    </Button>
  );
}

function ControlBar({
  join,
  detail,
  layout,
  onLayout,
  panel,
  onPanel,
  onDetail,
}: {
  join: ClassJoin;
  detail: ClassDetail;
  layout: ClassroomLayout;
  onLayout: (layout: ClassroomLayout) => void;
  panel: Panel;
  onPanel: (panel: Panel) => void;
  onDetail: (detail: ClassDetail) => void;
}) {
  const p = join.permissions;
  const host = p.role === "host";
  const allowed = useAllowedSources();
  const { localParticipant } = useLocalParticipant();
  const hand = useParticipantAttribute("hand", { participant: localParticipant });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <footer className="border-t border-background/10 px-4 py-3">
      {error && (
        <p role="alert" className="mb-2 text-center text-sm text-destructive-foreground">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        {allowed.microphone && (
          <DeviceToggle
            source={Track.Source.Microphone}
            label="Microphone"
            on={<Mic aria-hidden="true" />}
            off={<MicOff aria-hidden="true" />}
          />
        )}
        {allowed.camera && (
          <DeviceToggle
            source={Track.Source.Camera}
            label="Camera"
            on={<Video aria-hidden="true" />}
            off={<VideoOff aria-hidden="true" />}
          />
        )}
        {allowed.screen && (
          <DeviceToggle
            source={Track.Source.ScreenShare}
            label="Share screen"
            on={<MonitorUp aria-hidden="true" />}
            off={<MonitorUp aria-hidden="true" />}
          />
        )}
        {(allowed.camera || allowed.microphone) && (
          <MediaDeviceMenu
            className="inline-flex size-10 items-center justify-center rounded-md border border-background/30 hover:bg-background/10"
            aria-label="Choose camera and microphone"
            title="Choose camera and microphone"
          >
            <Settings2 aria-hidden="true" className="size-4" />
          </MediaDeviceMenu>
        )}
        {p.canRaiseHand && (
          <Button
            type="button"
            size="icon-lg"
            variant={hand ? "secondary" : "outline"}
            className={cn(
              !hand && "border-background/30 bg-transparent text-background hover:bg-background/10",
            )}
            aria-pressed={!!hand}
            aria-label={hand ? "Lower hand" : "Raise hand"}
            title={hand ? "Lower hand" : "Raise hand"}
            disabled={busy}
            onClick={() => run(() => api.classes.setHand(join.class.id, !hand))}
          >
            <Hand aria-hidden="true" />
          </Button>
        )}
        {p.layouts.length > 1 && (
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            className="border-background/30 bg-transparent text-background hover:bg-background/10"
            aria-label={layout === "gallery" ? "Speaker view" : "Gallery view"}
            title={layout === "gallery" ? "Speaker view" : "Gallery view"}
            onClick={() => onLayout(layout === "gallery" ? "speaker" : "gallery")}
          >
            {layout === "gallery" ? (
              <Presentation aria-hidden="true" />
            ) : (
              <LayoutGrid aria-hidden="true" />
            )}
          </Button>
        )}
        {p.canChat && (
          <Button
            type="button"
            size="icon-lg"
            variant={panel === "chat" ? "secondary" : "outline"}
            className={cn(
              panel !== "chat" &&
                "border-background/30 bg-transparent text-background hover:bg-background/10",
            )}
            aria-pressed={panel === "chat"}
            aria-label="Chat"
            title="Chat"
            onClick={() => onPanel(panel === "chat" ? null : "chat")}
          >
            <MessageSquare aria-hidden="true" />
          </Button>
        )}
        <Button
          type="button"
          size="icon-lg"
          variant={panel === "people" ? "secondary" : "outline"}
          className={cn(
            panel !== "people" &&
              "border-background/30 bg-transparent text-background hover:bg-background/10",
          )}
          aria-pressed={panel === "people"}
          aria-label="People"
          title="People"
          onClick={() => onPanel(panel === "people" ? null : "people")}
        >
          <Users aria-hidden="true" />
        </Button>
        {host && p.canModerate && (
          <Button
            type="button"
            size="icon-lg"
            variant="outline"
            className="border-background/30 bg-transparent text-background hover:bg-background/10"
            aria-label={detail.locked ? "Unlock class" : "Lock class"}
            title={detail.locked ? "Unlock class" : "Lock class"}
            disabled={busy}
            onClick={() =>
              run(async () =>
                onDetail(
                  await api.classes.control(detail.id, { action: "lock", locked: !detail.locked }),
                ),
              )
            }
          >
            {detail.locked ? <LockOpen aria-hidden="true" /> : <Lock aria-hidden="true" />}
          </Button>
        )}
        {host && p.canRecord && <RecordButton detail={detail} onDetail={onDetail} />}
        <LeaveButton host={host} classId={detail.id} />
      </div>
    </footer>
  );
}

function RecordButton({
  detail,
  onDetail,
}: {
  detail: ClassDetail;
  onDetail: (d: ClassDetail) => void;
}) {
  const recording = useIsRecording();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function toggle() {
    setBusy(true);
    setError(null);
    try {
      await api.classes.recording(detail.id, recording ? "stop" : "start");
      onDetail(await api.classes.get(detail.id));
    } catch (e) {
      const failure = toFormFailure(e);
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <span className="relative">
      <Button
        type="button"
        size="icon-lg"
        variant={recording ? "destructive" : "outline"}
        className={cn(
          !recording &&
            "border-background/30 bg-transparent text-background hover:bg-background/10",
        )}
        aria-pressed={recording}
        aria-label={recording ? "Stop recording" : "Start recording"}
        title={recording ? "Stop recording" : "Start recording"}
        disabled={busy}
        onClick={() => void toggle()}
      >
        <Circle aria-hidden="true" className={cn(recording && "fill-current")} />
      </Button>
      {error && (
        <span
          role="alert"
          className="absolute bottom-12 left-1/2 w-64 -translate-x-1/2 rounded-md bg-background p-2 text-xs text-foreground shadow"
        >
          {error}
        </span>
      )}
    </span>
  );
}

function LeaveButton({ host, classId }: { host: boolean; classId: string }) {
  const room = useRoomContext();
  const [confirming, setConfirming] = useState(false);
  const leave = useCallback(() => {
    void room.disconnect();
  }, [room]);
  if (!host) {
    return (
      <Button type="button" variant="destructive" onClick={leave}>
        <LogOut aria-hidden="true" /> Leave
      </Button>
    );
  }
  return confirming ? (
    <span className="flex items-center gap-2">
      <Button
        type="button"
        variant="destructive"
        onClick={() => {
          // Ending deletes the room on the server, which disconnects everyone (us included).
          void api.classes.end(classId).catch(() => leave());
        }}
      >
        <PhoneOff aria-hidden="true" /> End for everyone
      </Button>
      <Button type="button" variant="secondary" onClick={leave}>
        Just leave
      </Button>
      <Button
        type="button"
        variant="ghost"
        className="text-background hover:bg-background/10"
        onClick={() => setConfirming(false)}
      >
        Cancel
      </Button>
    </span>
  ) : (
    <Button type="button" variant="destructive" onClick={() => setConfirming(true)}>
      <PhoneOff aria-hidden="true" /> Leave or end
    </Button>
  );
}

function ChatPanel({ enabled }: { enabled: boolean }) {
  const { chatMessages, send, isSending } = useChat();
  const [text, setText] = useState("");
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="border-b px-4 py-3 font-medium">Chat</h2>
      <ol
        className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-sm"
        aria-live="polite"
      >
        {chatMessages.length === 0 && <li className="text-muted-foreground">No messages yet.</li>}
        {chatMessages.map((m) => (
          <li key={m.id}>
            <span className="font-medium">{m.from?.name || "Someone"}</span>
            {m.from?.attributes.role === "host" && (
              <span className="text-muted-foreground"> · Instructor</span>
            )}
            <p className="break-words whitespace-pre-wrap">{m.message}</p>
          </li>
        ))}
      </ol>
      {enabled && (
        <form
          className="flex gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            const message = text.trim();
            if (!message) return;
            void send(message.slice(0, 1000)).then(() => setText(""));
          }}
        >
          <label htmlFor="class-chat" className="sr-only">
            Message
          </label>
          <input
            id="class-chat"
            value={text}
            maxLength={1000}
            onChange={(e) => setText(e.target.value)}
            className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2 text-sm"
            placeholder="Message the class"
          />
          <Button type="submit" size="sm" disabled={isSending || !text.trim()}>
            Send
          </Button>
        </form>
      )}
    </div>
  );
}

/** Everyone in the room; hosts get moderation actions. */
function PeoplePanel({
  join,
  detail,
  onDetail,
  spotlight,
}: {
  join: ClassJoin;
  detail: ClassDetail;
  onDetail: (detail: ClassDetail) => void;
  spotlight: string | null;
}) {
  const p = join.permissions;
  const host = p.role === "host";
  const participants = useParticipants();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = [...participants].sort((a, b) => {
    const handA = a.attributes.hand || "";
    const handB = b.attributes.hand || "";
    if (!!handA !== !!handB) return handA ? -1 : 1;
    if (handA && handB) return handA.localeCompare(handB);
    return (a.name ?? "").localeCompare(b.name ?? "");
  });

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <h2 className="border-b px-4 py-3 font-medium">People ({participants.length})</h2>
      {host && (
        <div className="flex flex-wrap gap-2 border-b p-3">
          <Button
            size="xs"
            variant="outline"
            disabled={busy}
            onClick={() => run(() => api.classes.control(detail.id, { action: "lower_all_hands" }))}
          >
            Lower all hands
          </Button>
          {p.canUseAdvancedControls && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => run(() => api.classes.control(detail.id, { action: "mute_all" }))}
            >
              Mute everyone
            </Button>
          )}
          {spotlight && p.mode !== "regular" && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() =>
                run(() => api.classes.control(detail.id, { action: "spotlight", userId: null }))
              }
            >
              Clear spotlight
            </Button>
          )}
        </div>
      )}
      {!host && detail.mode === "premium" && <ConsentToggle detail={detail} onDetail={onDetail} />}
      {error && (
        <p role="alert" className="px-4 pt-3 text-sm text-destructive">
          {error}
        </p>
      )}
      <ul className="flex min-h-0 flex-1 flex-col divide-y overflow-y-auto">
        {sorted.map((person) => (
          <PersonRow
            key={person.identity}
            person={person}
            classId={detail.id}
            host={host}
            mode={p.mode}
            advanced={p.canUseAdvancedControls}
            spotlighted={spotlight === person.identity}
            busy={busy}
            run={run}
          />
        ))}
      </ul>
    </div>
  );
}

function PersonRow({
  person,
  classId,
  host,
  mode,
  advanced,
  spotlighted,
  busy,
  run,
}: {
  person: Participant;
  classId: string;
  host: boolean;
  mode: ClassDetail["mode"];
  advanced: boolean;
  spotlighted: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const isHost = person.attributes.role === "host";
  const hand = person.attributes.hand;
  const sources = person.permissions?.canPublishSources ?? [];
  const micOn = person.isMicrophoneEnabled;
  const camOn = person.isCameraEnabled;
  const act = (body: Parameters<typeof api.classes.participant>[2]) =>
    run(() => api.classes.participant(classId, person.identity, body));
  return (
    <li className="flex flex-col gap-2 px-4 py-3 text-sm">
      <div className="flex items-center gap-2">
        <span className="min-w-0 flex-1 truncate font-medium">
          {person.name || "Participant"}
          {person.isLocal && <span className="text-muted-foreground"> (you)</span>}
          {isHost && <span className="text-muted-foreground"> · Instructor</span>}
        </span>
        {hand && (
          <span className="inline-flex items-center gap-1 text-xs text-warning-foreground">
            <Hand aria-hidden="true" className="size-3.5" /> Hand
          </span>
        )}
        {micOn ? (
          <Mic aria-label="Microphone on" className="size-4" />
        ) : (
          <MicOff aria-label="Microphone off" className="size-4 text-muted-foreground" />
        )}
        {camOn ? (
          <Video aria-label="Camera on" className="size-4" />
        ) : (
          <VideoOff aria-label="Camera off" className="size-4 text-muted-foreground" />
        )}
      </div>
      {host && !isHost && !person.isLocal && (
        <div className="flex flex-wrap gap-1.5">
          {hand && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => act({ action: "lower_hand" })}
            >
              Lower hand
            </Button>
          )}
          {micOn && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => act({ action: "mute", source: "microphone" })}
            >
              Mute
            </Button>
          )}
          {camOn && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() => act({ action: "mute", source: "camera" })}
            >
              Stop video
            </Button>
          )}
          {mode !== "regular" && (
            <>
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  act({ action: "set_devices", microphone: !sources.includes(SOURCE.microphone) })
                }
              >
                {sources.includes(SOURCE.microphone) ? "Block mic" : "Allow mic"}
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  act({ action: "set_devices", camera: !sources.includes(SOURCE.camera) })
                }
              >
                {sources.includes(SOURCE.camera) ? "Block camera" : "Allow camera"}
              </Button>
              <Button
                size="xs"
                variant="outline"
                disabled={busy}
                onClick={() =>
                  run(() =>
                    api.classes.control(classId, {
                      action: "spotlight",
                      userId: spotlighted ? null : person.identity,
                    }),
                  )
                }
              >
                {spotlighted ? "Remove spotlight" : "Spotlight"}
              </Button>
            </>
          )}
          {advanced && (
            <Button
              size="xs"
              variant="outline"
              disabled={busy}
              onClick={() =>
                act({ action: "set_devices", screenShare: !sources.includes(SOURCE.screen_share) })
              }
            >
              {sources.includes(SOURCE.screen_share) ? "Stop screen share" : "Allow screen share"}
            </Button>
          )}
          <Button
            size="xs"
            variant="destructive"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Remove ${person.name || "this student"} from the class?`)) {
                void act({ action: "remove" });
              }
            }}
          >
            Remove
          </Button>
        </div>
      )}
    </li>
  );
}

function ConsentToggle({
  detail,
  onDetail,
}: {
  detail: ClassDetail;
  onDetail: (d: ClassDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const granted = detail.viewer.recordingConsent === "granted";
  return (
    <div className="border-b p-3 text-sm">
      <p className="text-muted-foreground">
        {granted
          ? "You agreed to be recorded in this class."
          : "You haven’t agreed to be recorded. If the class is recorded, you watch privately."}
      </p>
      <Button
        size="xs"
        variant="outline"
        className="mt-2"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            // Changing consent during a recording reconnects you with the right visibility.
            onDetail(await api.classes.setRecordingConsent(detail.id, !granted));
          } finally {
            setBusy(false);
          }
        }}
      >
        {granted ? "Withdraw consent" : "Agree to be recorded"}
      </Button>
    </div>
  );
}
