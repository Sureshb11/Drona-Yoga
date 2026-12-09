import { ApiError } from "@repo/api-client";
import type { ClassDetail, ClassJoin } from "@repo/contracts";
import { Stack, router } from "expo-router";
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { Button, EmptyState, ErrorState, LoadingState } from "@/components/ui";
import { useOnForeground } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { requestDeviceAccess, type DeviceAccess } from "./device-permissions";
import { EXIT_COPY, canRejoin, type RoomExitKind } from "./exits";
import { Lobby } from "./lobby";

type Phase =
  | { kind: "lobby" }
  | { kind: "joining" }
  | { kind: "room"; join: ClassJoin; devices: DeviceAccess }
  | { kind: "out"; exit: RoomExitKind };

// The LiveKit room (WebRTC native module) is required only when a class is joined, so a build
// without the module can still open every other screen.
const LiveRoom = lazy(async () => ({
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  default: (require("./room") as typeof import("./room")).LiveRoom,
}));

/** How long the lobby waits between checks while the class hasn't opened. */
const LOBBY_POLL_MS = 10_000;

/**
 * One class: the lobby, then the live room, then what happened. The server decides access and
 * permissions on every join; a rejoin always fetches a fresh, short-lived token.
 */
export function ClassScreen({ classId }: { classId: string }) {
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [loadError, setLoadError] = useState<{ title: string; description: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "lobby" });
  const [devices, setDevices] = useState<DeviceAccess>({ camera: true, microphone: false });
  const retried = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setDetail(await api.classes.get(classId));
      setLoadError(null);
    } catch (e) {
      setLoadError(describeError(e));
    }
  }, [classId]);

  useEffect(() => {
    let live = true;
    api.classes.get(classId).then(
      (d) => live && setDetail(d),
      (e: unknown) => live && setLoadError(describeError(e)),
    );
    return () => {
      live = false;
    };
  }, [classId]);

  // Waiting in the lobby: keep checking (the instructor may start the class any moment).
  useEffect(() => {
    if (phase.kind !== "lobby") return;
    const id = setInterval(() => void refresh(), LOBBY_POLL_MS);
    return () => clearInterval(id);
  }, [phase.kind, refresh]);
  useOnForeground(() => {
    if (phase.kind === "lobby" || phase.kind === "out") void refresh();
  });

  const join = useCallback(async () => {
    setActionError(null);
    setPhase({ kind: "joining" });
    try {
      const credentials = await api.classes.join(classId);
      setDetail(credentials.class);
      const p = credentials.permissions;
      // Ask the OS only for what the student chose and the server allows.
      const granted = await requestDeviceAccess({
        camera: devices.camera && p.canPublishCamera,
        microphone: devices.microphone && p.canPublishMicrophone,
      });
      setPhase({ kind: "room", join: credentials, devices: granted });
      return true;
    } catch (e) {
      const reason =
        e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
      if (reason === "REMOVED") {
        setPhase({ kind: "out", exit: "removed" });
      } else {
        setActionError(describeError(e).description);
        setPhase({ kind: "lobby" });
      }
      void refresh();
      return false;
    }
  }, [classId, devices, refresh]);

  async function start() {
    setActionError(null);
    try {
      setDetail(await api.classes.start(classId));
      await join();
    } catch (e) {
      setActionError(describeError(e).description);
    }
  }

  const onExit = useCallback(
    async (exit: RoomExitKind) => {
      switch (exit) {
        case "removed":
          // Removed by a host, or reconnecting with new visibility (recording consent changed):
          // the server decides which by answering the rejoin.
          await join();
          return;
        case "connection_lost":
          // LiveKit already retried; one fresh join (new token) before asking the student.
          if (!retried.current) {
            retried.current = true;
            if (await join()) return;
          }
          setPhase({ kind: "out", exit });
          return;
        default:
          setPhase({ kind: "out", exit });
          void refresh();
      }
    },
    [join, refresh],
  );

  if (phase.kind === "room") {
    return (
      <>
        <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
        <Suspense fallback={<LoadingState label="Opening the classroom" />}>
          <LiveRoom
            key={phase.join.token}
            join={phase.join}
            devices={phase.devices}
            onExit={(exit) => void onExit(exit)}
            onConnected={() => {
              retried.current = false;
            }}
          />
        </Suspense>
      </>
    );
  }

  if (phase.kind === "out") {
    const copy = EXIT_COPY[phase.exit];
    return (
      <>
        <Stack.Screen options={{ headerShown: true, title: "" }} />
        <EmptyState
          title={copy.title}
          description={copy.text}
          action={
            <View style={{ gap: 12, alignSelf: "stretch" }}>
              {canRejoin(phase.exit) ? (
                <Button
                  label="Rejoin"
                  onPress={() => {
                    retried.current = false;
                    void join();
                  }}
                  testID="class-rejoin"
                />
              ) : null}
              <Button label="Back to classes" variant="outline" onPress={() => router.back()} />
            </View>
          }
        />
      </>
    );
  }

  if (!detail) {
    return loadError ? (
      <ErrorState
        title={loadError.title}
        description={loadError.description}
        onRetry={() => void refresh()}
      />
    ) : (
      <LoadingState label="Opening class" />
    );
  }

  return (
    <>
      {/* The lobby draws its own full-bleed header and back button. */}
      <Stack.Screen options={{ headerShown: false }} />
      <Lobby
        detail={detail}
        devices={devices}
        onDevices={setDevices}
        onDetail={setDetail}
        onJoin={() => void join()}
        onStart={() => void start()}
        joining={phase.kind === "joining"}
        error={actionError}
      />
    </>
  );
}
