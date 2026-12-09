import "./livekit-globals";
import Ionicons from "@expo/vector-icons/Ionicons";
import { RTCView } from "@livekit/react-native-webrtc";
import { useFocusEffect } from "expo-router";
import { createLocalVideoTrack, VideoPresets, type LocalVideoTrack } from "livekit-client";
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking, Pressable, View } from "react-native";
import { AppText } from "@/components/ui";
import { useAppTheme } from "@/lib/theme";
import { requestDeviceAccess } from "./device-permissions";

type Preview =
  | { kind: "starting" }
  | { kind: "live"; track: LocalVideoTrack }
  | { kind: "blocked" }
  | { kind: "failed" };

/** False once the app goes to the background, so the camera is never held there. */
function useAppActive() {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => setActive(next !== "background"));
    return () => sub.remove();
  }, []);
  return active;
}

/**
 * A local-only look at the front camera before joining. Nothing is published: the track never
 * leaves the phone and stops when the lobby is left, covered, backgrounded or the room opens (the
 * room starts its own camera with the server's permissions).
 */
export function CameraPreview() {
  const { ink, spacing, shape } = useAppTheme();
  const active = useAppActive();
  const [preview, setPreview] = useState<Preview>({ kind: "starting" });

  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      let cancelled = false;
      let track: LocalVideoTrack | null = null;
      void (async () => {
        const granted = await requestDeviceAccess({ camera: true, microphone: false });
        if (cancelled) return;
        if (!granted.camera) {
          setPreview({ kind: "blocked" });
          return;
        }
        try {
          const started = await createLocalVideoTrack({
            facingMode: "user",
            resolution: VideoPresets.h540.resolution,
          });
          if (cancelled) {
            started.stop();
            return;
          }
          track = started;
          setPreview({ kind: "live", track: started });
        } catch (e) {
          if (cancelled) return;
          // iOS asks when the camera starts; a refusal arrives as NotAllowedError.
          const denied = e instanceof Error && e.name === "NotAllowedError";
          setPreview({ kind: denied ? "blocked" : "failed" });
        }
      })();
      return () => {
        cancelled = true;
        track?.stop();
      };
    }, [active]),
  );

  if (preview.kind === "live" && active) {
    const url = (preview.track.mediaStream as unknown as { toURL(): string } | undefined)?.toURL();
    return (
      <RTCView
        streamURL={url ?? ""}
        mirror
        objectFit="cover"
        zOrder={0}
        style={{ flex: 1 }}
        testID="camera-preview"
      />
    );
  }

  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: spacing.sm,
        paddingHorizontal: spacing.lg,
        paddingBottom: 64,
      }}
    >
      <Ionicons
        name={preview.kind === "blocked" ? "videocam-off-outline" : "videocam-outline"}
        size={28}
        color={ink.fg}
      />
      <AppText variant="caption" style={{ color: ink.muted, textAlign: "center" }}>
        {preview.kind === "blocked"
          ? "Camera access is off for this app. Allow it in Settings to be seen in class."
          : preview.kind === "failed"
            ? "The camera couldn't start. You can still join and try again in class."
            : "Starting your camera"}
      </AppText>
      {preview.kind === "blocked" ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void Linking.openSettings()}
          testID="camera-settings"
          style={({ pressed }) => ({
            paddingHorizontal: spacing.lg,
            paddingVertical: spacing.sm,
            borderRadius: shape.pill,
            backgroundColor: ink.raised,
            opacity: pressed ? 0.8 : 1,
          })}
        >
          <AppText variant="caption" style={{ color: ink.fg, fontWeight: "700" }}>
            Open Settings
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
