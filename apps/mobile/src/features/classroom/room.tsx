import Ionicons from "@expo/vector-icons/Ionicons";
import {
  AudioSession,
  LiveKitRoom,
  useConnectionState,
  useLocalParticipant,
  useParticipants,
  useRoomContext,
  useTracks,
} from "@livekit/react-native";
import type { ClassDetail, ClassJoin, ClassroomLayout } from "@repo/contracts";
import { useKeepAwake } from "expo-keep-awake";
import {
  ConnectionState,
  type DisconnectReason,
  LocalVideoTrack,
  Room,
  RoomEvent,
  Track,
  VideoPresets,
} from "livekit-client";
import "./livekit-globals";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { Alert, AppState, Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";
import { ChatSheet } from "./chat-sheet";
import type { DeviceAccess } from "./device-permissions";
import { exitFor, type RoomExitKind } from "./exits";
import { PeopleSheet } from "./people-sheet";
import { useAllowedSources, useIsRecording, useRoomRevision, useSpotlight } from "./room-hooks";
import { ROOM_CHROME, StageView } from "./stage";

// WebRTC globals for livekit-client; must run before the first Room is created.

/**
 * The live room. Connects with the server-minted token; what the participant may publish is
 * enforced by LiveKit from that token (and live permission updates), not by this UI.
 */
export function LiveRoom({
  join,
  devices,
  onExit,
  onConnected,
}: {
  join: ClassJoin;
  devices: DeviceAccess;
  onExit: (exit: RoomExitKind) => void;
  onConnected: () => void;
}) {
  const quality =
    join.permissions.maxVideoQuality === "1080p" ? VideoPresets.h1080 : VideoPresets.h720;
  const room = useMemo(
    () =>
      new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: quality.resolution, facingMode: "user" },
        publishDefaults: {
          simulcast: true,
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
        },
      }),
    // A new token means a new connection (the parent keys this component by token).
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const exit = useEffectEvent((reason?: DisconnectReason) => onExit(exitFor(reason)));

  // The phone's audio session (speaker, Bluetooth, interruptions) for the length of the class.
  useEffect(() => {
    void AudioSession.startAudioSession();
    return () => {
      void AudioSession.stopAudioSession();
    };
  }, []);

  // The disconnect reason decides what comes next (left, ended, removed, lost).
  useEffect(() => {
    const onDisconnected = (reason?: DisconnectReason) => exit(reason);
    room.on(RoomEvent.Disconnected, onDisconnected);
    return () => {
      room.off(RoomEvent.Disconnected, onDisconnected);
    };
  }, [room]);

  // The screen stays on during class.
  useKeepAwake();

  return (
    <LiveKitRoom
      room={room}
      serverUrl={join.serverUrl}
      token={join.token}
      connect
      audio={devices.microphone && join.permissions.canPublishMicrophone}
      video={devices.camera && join.permissions.canPublishCamera}
      onConnected={onConnected}
    >
      <Stage join={join} />
    </LiveKitRoom>
  );
}

/** Turns the camera off while the app is in the background, and back on when it returns. */
function useBackgroundCamera() {
  const { localParticipant } = useLocalParticipant();
  const resume = useRef(false);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background" && localParticipant.isCameraEnabled) {
        resume.current = true;
        void localParticipant.setCameraEnabled(false);
      } else if (state === "active" && resume.current) {
        resume.current = false;
        void localParticipant.setCameraEnabled(true).catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, [localParticipant]);
}

function ConnectionBanner() {
  const state = useConnectionState();
  const { colors, spacing } = useAppTheme();
  if (state !== ConnectionState.Reconnecting && state !== ConnectionState.Connecting) return null;
  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: spacing.sm,
        padding: spacing.sm,
        backgroundColor: colors.warning,
      }}
    >
      <Ionicons name="cloud-offline-outline" size={16} color={colors.warningForeground} />
      <AppText
        variant="caption"
        style={{ color: colors.warningForeground }}
        testID="room-reconnecting"
      >
        {state === ConnectionState.Connecting ? "Connecting…" : "Connection dropped. Reconnecting…"}
      </AppText>
    </View>
  );
}

function ControlButton({
  icon,
  label,
  onPress,
  active = false,
  danger = false,
  disabled = false,
}: {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
  onPress: () => void;
  active?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => ({
        width: 54,
        height: 54,
        borderRadius: 27,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.5 : pressed ? 0.7 : 1,
        backgroundColor: danger ? colors.destructive : active ? colors.primary : ROOM_CHROME.bar,
      })}
    >
      <Ionicons
        name={icon}
        size={24}
        color={
          danger
            ? colors.destructiveForeground
            : active
              ? colors.primaryForeground
              : ROOM_CHROME.onStage
        }
      />
    </Pressable>
  );
}

/** Minutes and seconds since the class started, ticking on its own so the room doesn't re-render. */
function Elapsed({ since }: { since: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!since) return null;
  const total = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = String(total % 60).padStart(2, "0");
  return <>{h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`} · </>;
}

/** "8 in class": opens the people sheet. */
function PeopleCount({ onPress }: { onPress: () => void }) {
  const count = useParticipants().length;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`People, ${count} in class`}
      onPress={onPress}
      hitSlop={6}
      testID="room-people"
    >
      <AppText variant="caption" style={{ color: ROOM_CHROME.muted, fontWeight: "600" }}>
        {count} in class ›
      </AppText>
    </Pressable>
  );
}

function Stage({ join }: { join: ClassJoin }) {
  const p = join.permissions;
  const host = p.role === "host";
  const { colors, spacing, ink } = useAppTheme();
  const room = useRoomContext();
  const [layout, setLayout] = useState<ClassroomLayout>(
    p.layouts.includes("gallery") && host ? "gallery" : "speaker",
  );
  const [panel, setPanel] = useState<"chat" | "people" | null>(null);
  const [detail, setDetail] = useState<ClassDetail>(join.class);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const recording = useIsRecording();
  const spotlight = useSpotlight();
  const allowed = useAllowedSources();
  const { localParticipant, isCameraEnabled, isMicrophoneEnabled } = useLocalParticipant();
  useRoomRevision([RoomEvent.ParticipantAttributesChanged]);
  const hand = !!localParticipant.attributes.hand;
  useBackgroundCamera();

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: true },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: false },
  );

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  async function toggle(source: "camera" | "microphone") {
    try {
      if (source === "camera") await localParticipant.setCameraEnabled(!isCameraEnabled);
      else await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      setError(
        `We couldn't start your ${source}. Allow it in Settings for this app, then try again.`,
      );
    }
  }

  async function flipCamera() {
    const track = localParticipant.getTrackPublication(Track.Source.Camera)?.videoTrack;
    if (!(track instanceof LocalVideoTrack)) return;
    const next = facing === "user" ? "environment" : "user";
    await track.restartTrack({ facingMode: next }).then(
      () => setFacing(next),
      () => setError("We couldn't switch cameras."),
    );
  }

  function leave() {
    if (!host || !detail.viewer.canEnd) {
      void room.disconnect();
      return;
    }
    Alert.alert("Leave the class?", "You can end it for everyone or just leave.", [
      { text: "Cancel", style: "cancel" },
      { text: "Just leave", onPress: () => void room.disconnect() },
      {
        text: "End for everyone",
        style: "destructive",
        // Ending deletes the room on the server, which disconnects everyone (us included).
        onPress: () => void api.classes.end(detail.id).catch(() => room.disconnect()),
      },
    ]);
  }

  const pill = { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 } as const;
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: ROOM_CHROME.stage }}
      edges={["top", "bottom", "left", "right"]}
    >
      <ConnectionBanner />
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: spacing.sm,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing.xs,
        }}
      >
        <View
          style={[
            pill,
            {
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              backgroundColor: colors.destructive,
            },
          ]}
        >
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "white" }} />
          <AppText
            variant="caption"
            style={{ color: colors.destructiveForeground, fontWeight: "800", letterSpacing: 0.6 }}
          >
            LIVE
          </AppText>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText variant="bodyStrong" numberOfLines={1} style={{ color: ROOM_CHROME.onStage }}>
            {detail.title}
          </AppText>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <AppText variant="caption" style={{ color: ROOM_CHROME.muted }}>
              <Elapsed since={detail.startedAt} />
            </AppText>
            <PeopleCount onPress={() => setPanel("people")} />
          </View>
        </View>
        {recording ? (
          <View style={[pill, { backgroundColor: colors.destructive }]}>
            <AppText
              variant="caption"
              style={{ color: colors.destructiveForeground, fontWeight: "700" }}
            >
              Recording
            </AppText>
          </View>
        ) : null}
        {detail.locked ? (
          <Ionicons
            name="lock-closed"
            size={16}
            color={ROOM_CHROME.onStage}
            accessibilityLabel="Class locked"
          />
        ) : null}
        {p.layouts.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={layout === "gallery" ? "Speaker view" : "Gallery view"}
            onPress={() => setLayout(layout === "gallery" ? "speaker" : "gallery")}
            hitSlop={6}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: 38,
              paddingHorizontal: 12,
              borderRadius: 19,
              backgroundColor: ROOM_CHROME.bar,
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Ionicons
              name={layout === "gallery" ? "person-outline" : "grid-outline"}
              size={16}
              color={ROOM_CHROME.onStage}
            />
            <AppText variant="caption" style={{ color: ROOM_CHROME.onStage, fontWeight: "700" }}>
              {layout === "gallery" ? "Speaker" : "Grid"}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {join.limitedBy ? (
        <AppText
          variant="caption"
          style={{ color: ROOM_CHROME.muted, paddingHorizontal: spacing.lg }}
        >
          Some features are limited for you in this class.
        </AppText>
      ) : null}

      <View style={{ flex: 1 }}>
        <StageView
          tracks={tracks}
          mode={p.mode}
          spotlight={spotlight}
          layout={layout}
          onFlipCamera={allowed.camera && isCameraEnabled ? () => void flipCamera() : undefined}
        />
      </View>

      {hand ? (
        <View
          accessibilityRole="alert"
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            marginHorizontal: spacing.lg,
            marginBottom: spacing.xs,
            padding: spacing.md,
            borderRadius: 16,
            backgroundColor: ROOM_CHROME.bar,
          }}
        >
          <Ionicons name="hand-left" size={16} color={ink.brand} />
          <AppText variant="caption" style={{ color: ROOM_CHROME.onStage, flex: 1 }}>
            Hand raised. Your teacher sees it in their list.
          </AppText>
        </View>
      ) : null}

      {error ? (
        <Pressable
          onPress={() => setError(null)}
          accessibilityRole="alert"
          style={{ padding: spacing.sm }}
        >
          <AppText variant="caption" style={{ color: ROOM_CHROME.onStage, textAlign: "center" }}>
            {error} (tap to dismiss)
          </AppText>
        </Pressable>
      ) : null}

      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: spacing.md,
          paddingHorizontal: spacing.lg,
          paddingTop: spacing.sm,
          paddingBottom: spacing.md,
        }}
      >
        {allowed.microphone ? (
          <ControlButton
            icon={isMicrophoneEnabled ? "mic" : "mic-off"}
            label={isMicrophoneEnabled ? "Mute microphone" : "Unmute microphone"}
            danger={!isMicrophoneEnabled}
            onPress={() => void toggle("microphone")}
          />
        ) : null}
        {allowed.camera ? (
          <ControlButton
            icon={isCameraEnabled ? "videocam" : "videocam-off"}
            label={isCameraEnabled ? "Turn camera off" : "Turn camera on"}
            onPress={() => void toggle("camera")}
          />
        ) : null}
        {p.canRaiseHand ? (
          <ControlButton
            icon={hand ? "hand-left" : "hand-left-outline"}
            label={hand ? "Lower hand" : "Raise hand"}
            active={hand}
            disabled={busy}
            onPress={() => void run(() => api.classes.setHand(detail.id, !hand))}
          />
        ) : null}
        {p.canChat ? (
          <ControlButton
            icon="chatbubble-ellipses-outline"
            label="Chat"
            onPress={() => setPanel("chat")}
          />
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={host ? "Leave or end class" : "Leave class"}
          onPress={leave}
          testID="room-leave"
          style={({ pressed }) => ({
            height: 54,
            paddingHorizontal: spacing.lg,
            borderRadius: 27,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.destructive,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <AppText variant="bodyStrong" style={{ color: colors.destructiveForeground }}>
            Leave
          </AppText>
        </Pressable>
      </View>

      {p.canChat ? <ChatSheet visible={panel === "chat"} onClose={() => setPanel(null)} /> : null}
      <PeopleSheet
        visible={panel === "people"}
        onClose={() => setPanel(null)}
        join={join}
        detail={detail}
        onDetail={setDetail}
      />
    </SafeAreaView>
  );
}
