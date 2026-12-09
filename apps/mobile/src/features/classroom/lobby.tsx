import Ionicons from "@expo/vector-icons/Ionicons";
import type { ClassDetail } from "@repo/contracts";
import { router } from "expo-router";
import { Component, type ComponentProps, type ReactNode, Suspense, lazy, useState } from "react";
import { Image, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppText, Avatar, Button, Card, Notice, StatusBadge } from "@/components/ui";
import { checkoutEnabled } from "@/features/billing/checkout-flag";
import { MODE_LABEL } from "@/features/classes/mode";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDateTime, formatDay, formatStartsIn, formatTimeRange } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import type { DeviceAccess } from "./device-permissions";
import { UPGRADE } from "./exits";

// Licensed artwork recoloured to the brand by scripts/recolor-illustrations.mjs.
const LOBBY_ART = require("../../../assets/illustrations/lobby-sunset.jpg") as number;

// The camera preview loads the WebRTC native module, so it is required only when shown (like the
// room), and a build without the module falls back to the plain camera box.
const CameraPreview = lazy(async () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  default: (require("./camera-preview") as typeof import("./camera-preview")).CameraPreview,
}));

/** Shows `fallback` instead of the preview if the camera module can't load. */
class PreviewBoundary extends Component<{ fallback: ReactNode; children: ReactNode }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** The camera box without a live picture: an icon and one line. */
function CameraPlaceholder({ camera }: { camera: boolean }) {
  const { spacing, ink } = useAppTheme();
  return (
    <View
      style={{
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        gap: spacing.sm,
        paddingBottom: 64,
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 32,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: ink.raised,
        }}
      >
        <Ionicons
          name={camera ? "videocam-outline" : "videocam-off-outline"}
          size={28}
          color={ink.fg}
        />
      </View>
      <AppText
        variant="caption"
        style={{ color: ink.muted, textAlign: "center", alignSelf: "stretch" }}
      >
        {camera ? "Your camera turns on when you join" : "You join with your camera off"}
      </AppText>
    </View>
  );
}

/** A round on/off device toggle: paper when on, red with a slashed icon when off. */
function DeviceToggle({
  on,
  icon,
  offIcon,
  label,
  onChange,
  testID,
}: {
  on: boolean;
  icon: ComponentProps<typeof Ionicons>["name"];
  offIcon: ComponentProps<typeof Ionicons>["name"];
  label: string;
  onChange: (on: boolean) => void;
  testID: string;
}) {
  const { colors, ink } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: on }}
      onPress={() => {
        haptics.select();
        onChange(!on);
      }}
      hitSlop={6}
      testID={testID}
      style={({ pressed }) => ({
        width: 54,
        height: 54,
        borderRadius: 27,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: on ? ink.fg : colors.destructive,
        opacity: pressed ? 0.8 : 1,
      })}
    >
      <Ionicons
        name={on ? icon : offIcon}
        size={24}
        color={on ? ink.bg : colors.destructiveForeground}
      />
    </Pressable>
  );
}

/**
 * Before the room: what the server allows (and why not), recording consent for Premium classes,
 * and which devices to start with. Every choice is re-checked by the server and LiveKit.
 */
export function Lobby({
  detail,
  devices,
  onDevices,
  onDetail,
  onJoin,
  onStart,
  joining,
  error,
}: {
  detail: ClassDetail;
  devices: DeviceAccess;
  onDevices: (devices: DeviceAccess) => void;
  onDetail: (detail: ClassDetail) => void;
  onJoin: () => void;
  onStart: () => void;
  joining: boolean;
  error: string | null;
}) {
  const { colors, spacing, shape, ink } = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { viewer } = detail;
  const access = viewer.access;
  const host = viewer.role === "host";
  const permissions = access.allowed ? access.permissions : null;
  const needsConsent = !host && detail.mode === "premium" && viewer.recordingConsent === null;
  const upgrade = !access.allowed && checkoutEnabled ? UPGRADE[access.reason] : undefined;
  const [consentBusy, setConsentBusy] = useState(false);
  const [consentError, setConsentError] = useState<string | null>(null);

  async function consent(granted: boolean) {
    setConsentBusy(true);
    setConsentError(null);
    try {
      onDetail(await api.classes.setRecordingConsent(detail.id, granted));
    } catch (e) {
      setConsentError(describeError(e).description);
    } finally {
      setConsentBusy(false);
    }
  }

  const waiting = !access.allowed
    ? access.reason === "TOO_EARLY"
      ? `The class opens at ${formatDateTime(detail.joinOpensAt)}.`
      : access.message
    : null;

  const hero = Math.min(Math.round(width * 0.78), 340);
  const chip =
    detail.status === "live"
      ? "Live now"
      : detail.status === "scheduled"
        ? formatStartsIn(detail.startsAt, new Date())
        : null;
  const canUseDevices =
    !!permissions && (permissions.canPublishCamera || permissions.canPublishMicrophone);
  // A local look at the camera, only when the server lets this student publish it and they want it.
  const preview = !!permissions?.canPublishCamera && devices.camera;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        bounces={false}
        contentContainerStyle={{ flexGrow: 1 }}
        keyboardShouldPersistTaps="handled"
      >
        <Image
          source={LOBBY_ART}
          accessible={false}
          resizeMode="cover"
          style={{ width: "100%", height: hero }}
        />
        <View
          style={{
            flexGrow: 1,
            marginTop: -shape.sheet,
            borderTopLeftRadius: shape.sheet,
            borderTopRightRadius: shape.sheet,
            backgroundColor: colors.background,
            paddingHorizontal: spacing.xl,
            paddingTop: spacing.xl,
            paddingBottom: insets.bottom + spacing.lg,
            gap: spacing.lg,
          }}
        >
          <View style={{ gap: spacing.xs }}>
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                alignItems: "center",
                gap: spacing.sm,
              }}
            >
              <StatusBadge status={detail.status} />
              <AppText variant="caption" tone="brand" style={{ fontWeight: "700" }}>
                {MODE_LABEL[detail.mode]} class
              </AppText>
              {detail.recording.active ? (
                <AppText variant="caption" tone="danger" style={{ fontWeight: "700" }}>
                  Recording
                </AppText>
              ) : null}
            </View>
            <AppText variant="title" testID="class-title">
              {detail.title}
            </AppText>
            <AppText tone="muted">
              {detail.batch.name === detail.title ? "" : `${detail.batch.name} · `}
              {formatDay(detail.startsAt)}, {formatTimeRange(detail.startsAt, detail.endsAt)}
            </AppText>
          </View>

          {detail.status === "cancelled" ? (
            <Notice
              tone="danger"
              title="This class was cancelled"
              description={detail.cancelledReason ?? undefined}
            />
          ) : null}

          {waiting ? (
            <Notice
              tone={access.allowed ? "info" : upgrade ? "danger" : "info"}
              title={waiting}
              testID="class-denied"
            />
          ) : null}
          {upgrade ? (
            <Button
              label={upgrade}
              onPress={() => router.push("/membership/plans")}
              testID="class-upgrade"
            />
          ) : null}

          {needsConsent ? (
            <Card testID="consent-card">
              <AppText variant="heading">This class may be recorded</AppText>
              <AppText tone="muted">
                Premium classes can be recorded for students with recorded-class access. If you
                agree, you may appear in the recording. If you don&apos;t, you still join, but you
                watch privately and stay off camera.
              </AppText>
              {consentError ? <AppText tone="danger">{consentError}</AppText> : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }}>
                <Button
                  label="I agree"
                  size="sm"
                  loading={consentBusy}
                  onPress={() => void consent(true)}
                  testID="consent-yes"
                />
                <Button
                  label="Watch privately"
                  size="sm"
                  variant="outline"
                  disabled={consentBusy}
                  onPress={() => void consent(false)}
                  testID="consent-no"
                />
              </View>
            </Card>
          ) : null}

          {permissions && canUseDevices ? (
            <View style={{ gap: spacing.sm }}>
              <View
                style={{
                  height: preview ? 300 : 196,
                  borderRadius: shape.card + 4,
                  overflow: "hidden",
                  backgroundColor: ink.bg,
                }}
              >
                {preview ? (
                  <PreviewBoundary fallback={<CameraPlaceholder camera />}>
                    <Suspense fallback={<CameraPlaceholder camera />}>
                      <CameraPreview />
                    </Suspense>
                  </PreviewBoundary>
                ) : (
                  <CameraPlaceholder camera={devices.camera} />
                )}
                <View
                  style={{
                    position: "absolute",
                    bottom: spacing.md,
                    left: 0,
                    right: 0,
                    justifyContent: "center",
                    flexDirection: "row",
                    gap: spacing.lg,
                  }}
                >
                  {permissions.canPublishMicrophone ? (
                    <DeviceToggle
                      on={devices.microphone}
                      icon="mic"
                      offIcon="mic-off"
                      label="Microphone"
                      onChange={(microphone) => onDevices({ ...devices, microphone })}
                      testID="device-microphone"
                    />
                  ) : null}
                  {permissions.canPublishCamera ? (
                    <DeviceToggle
                      on={devices.camera}
                      icon="videocam"
                      offIcon="videocam-off"
                      label="Camera"
                      onChange={(camera) => onDevices({ ...devices, camera })}
                      testID="device-camera"
                    />
                  ) : null}
                </View>
              </View>
              <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
                {permissions.canPublishMicrophone
                  ? devices.microphone
                    ? "Mic on"
                    : "Mic off"
                  : "Mic not used"}{" "}
                ·{" "}
                {permissions.canPublishCamera
                  ? devices.camera
                    ? "Camera on"
                    : "Camera off"
                  : "Camera not used"}
                . You can change these in class.
              </AppText>
            </View>
          ) : permissions ? (
            <Card>
              <AppText tone="muted" testID="watch-only">
                You&apos;ll watch and listen in this class. Your camera and microphone stay off.
              </AppText>
            </Card>
          ) : null}

          {detail.instructor && !host ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: spacing.md,
                padding: spacing.md,
                borderRadius: shape.card,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.card,
              }}
            >
              <Avatar name={detail.instructor.name} size={42} />
              <View style={{ flex: 1 }}>
                <AppText variant="bodyStrong" numberOfLines={1}>
                  {detail.status === "live"
                    ? `${detail.instructor.name} has started the class`
                    : `${detail.instructor.name} teaches this class`}
                </AppText>
                <AppText variant="caption" tone="muted" numberOfLines={1}>
                  {detail.batch.name}
                </AppText>
              </View>
            </View>
          ) : null}

          {error ? <Notice tone="danger" title={error} testID="class-error" /> : null}

          <View style={{ flexGrow: 1 }} />
          {viewer.canStart && detail.status === "scheduled" ? (
            <Button
              label="Start class"
              size="lg"
              fullWidth
              loading={joining}
              onPress={onStart}
              testID="class-start"
            />
          ) : access.allowed ? (
            <Button
              label={host ? "Enter class" : "Join class"}
              size="lg"
              fullWidth
              loading={joining}
              disabled={needsConsent}
              onPress={onJoin}
              testID="class-join"
            />
          ) : null}
          {!access.allowed && (access.reason === "TOO_EARLY" || access.reason === "NOT_STARTED") ? (
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
              This page checks again every few seconds.
            </AppText>
          ) : null}
        </View>
      </ScrollView>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Back"
        onPress={() => router.back()}
        hitSlop={8}
        style={({ pressed }) => ({
          position: "absolute",
          top: insets.top + spacing.sm,
          left: spacing.lg,
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: pressed ? colors.muted : colors.background,
        })}
      >
        <Ionicons name="chevron-back" size={22} color={colors.foreground} />
      </Pressable>
      {chip ? (
        <View
          style={{
            position: "absolute",
            top: insets.top + spacing.sm + 6,
            right: spacing.lg,
            paddingHorizontal: spacing.md,
            paddingVertical: 7,
            borderRadius: shape.pill,
            backgroundColor: ink.bg,
          }}
        >
          <AppText variant="caption" style={{ color: ink.fg, fontWeight: "700" }}>
            {chip}
          </AppText>
        </View>
      ) : null}
    </View>
  );
}
