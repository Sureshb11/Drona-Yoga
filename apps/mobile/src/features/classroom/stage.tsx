import { VideoTrack, type TrackReferenceOrPlaceholder } from "@livekit/react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import type { ClassroomLayout, ClassroomMode } from "@repo/contracts";
import { RoomEvent, Track } from "livekit-client";
import { FlatList, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { AppText, Avatar } from "@/components/ui";
import { useAppTheme } from "@/lib/theme";
import { arrangeStage, isTrackReference, splitSelf } from "./arrange";
import { useRoomRevision } from "./room-hooks";

/**
 * Neutral video chrome (not brand colours): a warm near-black stage, slightly lighter tiles and
 * light overlays, so video reads the same whatever the brand.
 */
export const ROOM_CHROME = {
  stage: "#100E0D",
  tile: "#221D1A",
  onStage: "white",
  muted: "rgba(255,255,255,0.72)",
  overlay: "rgba(0,0,0,0.6)",
  bar: "rgba(255,255,255,0.12)",
} as const;

function Tile({
  trackRef,
  large = false,
}: {
  trackRef: TrackReferenceOrPlaceholder;
  large?: boolean;
}) {
  const { colors, spacing } = useAppTheme();
  const p = trackRef.participant;
  const name = p.name || p.identity;
  const screen = trackRef.source === Track.Source.ScreenShare;
  const showVideo =
    isTrackReference(trackRef) && !trackRef.publication.isMuted && !!trackRef.publication.track;
  const hand = !!p.attributes.hand;
  const host = p.attributes.role === "host";
  return (
    <View
      accessible
      accessibilityLabel={`${name}${host ? ", instructor" : ""}${hand ? ", hand raised" : ""}${screen ? ", screen share" : ""}`}
      style={{
        flex: 1,
        borderRadius: large ? 24 : 16,
        overflow: "hidden",
        backgroundColor: ROOM_CHROME.tile,
        borderWidth: p.isSpeaking ? 3 : 0,
        borderColor: colors.primary,
      }}
    >
      {showVideo ? (
        <VideoTrack
          trackRef={trackRef}
          style={{ flex: 1 }}
          objectFit={screen || large ? "contain" : "cover"}
          mirror={p.isLocal && !screen}
        />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Avatar name={name} size={large ? 96 : 48} />
        </View>
      )}
      <View
        style={{
          position: "absolute",
          left: large ? spacing.md : spacing.xs,
          bottom: large ? spacing.md : spacing.xs,
          right: large ? spacing.md : spacing.xs,
          flexDirection: "row",
          alignItems: "center",
          gap: 4,
        }}
      >
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            maxWidth: "100%",
            paddingHorizontal: large ? 10 : 6,
            paddingVertical: large ? 5 : 2,
            borderRadius: 999,
            backgroundColor: ROOM_CHROME.overlay,
          }}
        >
          {!screen && !p.isMicrophoneEnabled ? (
            <Ionicons name="mic-off" size={12} color={ROOM_CHROME.onStage} />
          ) : null}
          {hand ? <Ionicons name="hand-left" size={12} color={colors.warning} /> : null}
          <AppText
            variant="caption"
            numberOfLines={1}
            style={{ color: ROOM_CHROME.onStage, flexShrink: 1 }}
          >
            {screen ? `${name} (screen)` : p.isLocal ? "You" : name}
            {host && !screen ? " · Teacher" : ""}
          </AppText>
        </View>
      </View>
    </View>
  );
}

/** Speaker or gallery layout, adapting to portrait, landscape and tablets. */
export function StageView({
  tracks,
  mode,
  spotlight,
  layout,
  onFlipCamera,
}: {
  tracks: TrackReferenceOrPlaceholder[];
  mode: ClassroomMode;
  spotlight: string | null;
  layout: ClassroomLayout;
  /** Shown on the floating self view when the viewer's camera is on. */
  onFlipCamera?: () => void;
}) {
  const { spacing } = useAppTheme();
  const { width, height } = useWindowDimensions();
  // Hand raises and mute changes arrive as participant events; re-render the tiles on them.
  useRoomRevision([
    RoomEvent.ParticipantAttributesChanged,
    RoomEvent.TrackMuted,
    RoomEvent.TrackUnmuted,
    RoomEvent.ActiveSpeakersChanged,
  ]);
  const landscape = width > height;
  const { focus, others } = arrangeStage(tracks, mode, spotlight);

  if (!focus) {
    return (
      <View
        style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.xl }}
      >
        <AppText style={{ color: ROOM_CHROME.onStage, textAlign: "center" }}>
          Waiting for the instructor to join.
        </AppText>
      </View>
    );
  }

  if (layout === "gallery") {
    const all = [focus, ...others];
    const columns = width >= 900 ? 4 : landscape || width >= 600 ? 3 : all.length > 1 ? 2 : 1;
    return (
      <FlatList
        key={columns}
        data={all}
        numColumns={columns}
        keyExtractor={(t) => `${t.participant.identity}:${t.source}`}
        contentContainerStyle={{ padding: spacing.xs, gap: spacing.xs }}
        columnWrapperStyle={columns > 1 ? { gap: spacing.xs } : undefined}
        renderItem={({ item }) => (
          <View style={{ flex: 1 / columns, aspectRatio: landscape ? 16 / 9 : 3 / 4 }}>
            <Tile trackRef={item} />
          </View>
        )}
      />
    );
  }

  // On a portrait phone your own camera floats over the stage; in landscape it stays in the strip.
  const { self, rest } = landscape ? { self: undefined, rest: others } : splitSelf(others);
  const thumb = landscape ? { width: 160, height: 90 } : { width: 84, height: 112 };
  return (
    <View
      style={{
        flex: 1,
        flexDirection: landscape ? "row" : "column",
        gap: spacing.sm,
        padding: spacing.sm,
      }}
    >
      <View style={{ flex: 1 }}>
        <Tile trackRef={focus} large />
        {self ? (
          <View
            style={{
              position: "absolute",
              top: spacing.md,
              right: spacing.md,
              width: 96,
              height: 128,
              borderRadius: 18,
              borderWidth: 2,
              borderColor: "rgba(255,255,255,0.25)",
              overflow: "hidden",
            }}
          >
            <Tile trackRef={self} />
            {onFlipCamera ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Switch camera"
                onPress={onFlipCamera}
                hitSlop={8}
                style={{
                  position: "absolute",
                  top: 6,
                  right: 6,
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: ROOM_CHROME.overlay,
                }}
              >
                <Ionicons name="camera-reverse-outline" size={18} color={ROOM_CHROME.onStage} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
      {rest.length > 0 ? (
        <ScrollView
          horizontal={!landscape}
          style={landscape ? { maxWidth: thumb.width } : { maxHeight: thumb.height }}
          contentContainerStyle={{ gap: spacing.sm }}
          showsHorizontalScrollIndicator={false}
        >
          {rest.map((t) => (
            <View key={`${t.participant.identity}:${t.source}`} style={thumb}>
              <Tile trackRef={t} />
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
