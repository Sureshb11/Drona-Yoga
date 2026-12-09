"use client";

import { createLocalVideoTrack, type LocalVideoTrack } from "livekit-client";
import {
  CalendarClock,
  CalendarX,
  CheckCircle2,
  Lock,
  Mic,
  MicOff,
  Video,
  VideoOff,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClassDetail, ClassJoin, ClassroomDenial } from "@repo/contracts";
import { ApiError } from "@repo/api-client";
import { ModeBadge } from "@/components/common/mode-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDateTime, formatTimeRange } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ClassRoom, type RoomExit } from "./class-room";

type Phase =
  | { kind: "lobby" }
  | { kind: "joining" }
  | { kind: "room"; join: ClassJoin; attempt: number }
  | { kind: "out"; exit: Exclude<RoomExit["kind"], "removed"> | "removed" };

const UPGRADE: Partial<Record<ClassroomDenial, { href: string; cta: string }>> = {
  SUBSCRIPTION_REQUIRED: { href: "/student/plans", cta: "View plans" },
  ADDON_REQUIRED: { href: "/student/plans/add-ons", cta: "View add-ons" },
};

/** How long the lobby waits between checks while the class hasn’t opened. */
const LOBBY_POLL_MS = 10_000;

/**
 * The classroom for students and instructors: a lobby that shows what the server allows (and
 * why not), recording consent for Premium classes, a camera check, then the live room.
 */
export function LiveClassroom({ classId, backHref }: { classId: string; backHref: string }) {
  const [detail, setDetail] = useState<ClassDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "lobby" });
  const [devices, setDevices] = useState({ camera: true, microphone: false });
  const retried = useRef(false);

  const refresh = useCallback(async () => {
    try {
      setDetail(await api.classes.get(classId));
      setLoadError(null);
    } catch (e) {
      setLoadError(toFormFailure(e).message);
    }
  }, [classId]);

  useEffect(() => {
    api.classes
      .get(classId)
      .then(setDetail)
      .catch((e: unknown) => setLoadError(toFormFailure(e).message));
  }, [classId]);

  // While waiting in the lobby, keep checking (the instructor may start the class any moment).
  useEffect(() => {
    if (phase.kind !== "lobby") return;
    const id = window.setInterval(() => void refresh(), LOBBY_POLL_MS);
    return () => window.clearInterval(id);
  }, [phase.kind, refresh]);

  const join = useCallback(async () => {
    setActionError(null);
    setPhase({ kind: "joining" });
    try {
      const credentials = await api.classes.join(classId);
      setDetail(credentials.class);
      setPhase((prev) => ({
        kind: "room",
        join: credentials,
        attempt: prev.kind === "room" ? prev.attempt + 1 : 0,
      }));
      return true;
    } catch (e) {
      const reason =
        e instanceof ApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
      if (reason === "REMOVED") {
        setPhase({ kind: "out", exit: "removed" });
      } else {
        setActionError(toFormFailure(e).message);
        setPhase({ kind: "lobby" });
      }
      void refresh();
      return false;
    }
  }, [classId, refresh]);

  async function start() {
    setActionError(null);
    try {
      setDetail(await api.classes.start(classId));
      await join();
    } catch (e) {
      setActionError(toFormFailure(e).message);
    }
  }

  async function onExit(exit: RoomExit) {
    switch (exit.kind) {
      case "removed":
        // Removed by a host, or reconnecting with new visibility (recording consent changed):
        // the server decides which by answering the rejoin.
        await join();
        return;
      case "connection_lost":
        // LiveKit already retried; one fresh join (new token) before asking the user.
        if (!retried.current) {
          retried.current = true;
          if (await join()) return;
        }
        setPhase({ kind: "out", exit: "connection_lost" });
        return;
      default:
        setPhase({ kind: "out", exit: exit.kind });
        void refresh();
    }
  }

  if (phase.kind === "room") {
    return (
      <ClassRoom
        key={phase.join.token}
        join={phase.join}
        devices={devices}
        onExit={(exit) => void onExit(exit)}
      />
    );
  }

  if (phase.kind === "out") {
    const copy = {
      left: {
        icon: CheckCircle2,
        title: "You left the class",
        text: "You can rejoin while it’s live.",
      },
      ended: {
        icon: CheckCircle2,
        title: "This class has ended",
        text: "Attendance is recorded automatically.",
      },
      removed: {
        icon: Lock,
        title: "You were removed from this class",
        text: "Ask your instructor if this was a mistake.",
      },
      duplicate: {
        icon: Lock,
        title: "You joined from another tab or device",
        text: "This window was disconnected. Rejoin here to move the class back.",
      },
      connection_lost: {
        icon: CalendarX,
        title: "Connection lost",
        text: "We couldn’t reconnect you. Check your internet connection and rejoin.",
      },
    }[phase.exit];
    const canRejoin = phase.exit !== "ended" && phase.exit !== "removed";
    return (
      <Centered icon={copy.icon} title={copy.title} text={copy.text}>
        {canRejoin && (
          <Button
            onClick={() => {
              retried.current = false;
              void join();
            }}
          >
            Rejoin
          </Button>
        )}
        <Button asChild variant="outline">
          <Link href={backHref}>Back to classes</Link>
        </Button>
      </Centered>
    );
  }

  if (!detail) {
    return loadError ? (
      <Centered icon={CalendarX} title="We couldn’t open this class" text={loadError}>
        <Button onClick={() => void refresh()}>Try again</Button>
        <Button asChild variant="outline">
          <Link href={backHref}>Back to classes</Link>
        </Button>
      </Centered>
    ) : (
      <div className="grid min-h-dvh place-items-center" aria-busy="true">
        <Skeleton className="h-64 w-full max-w-lg" />
      </div>
    );
  }

  return (
    <Lobby
      detail={detail}
      backHref={backHref}
      devices={devices}
      onDevices={setDevices}
      onDetail={setDetail}
      onJoin={() => void join()}
      onStart={() => void start()}
      joining={phase.kind === "joining"}
      error={actionError}
    />
  );
}

function Centered({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: typeof CheckCircle2;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <main id="main-content" className="surface-tint grid min-h-dvh place-items-center px-6 py-16">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <span className="grid size-14 place-items-center rounded-full bg-accent text-accent-foreground">
          <Icon aria-hidden="true" className="size-6" />
        </span>
        <h1 className="text-title">{title}</h1>
        <p className="text-muted-foreground">{text}</p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">{children}</div>
      </div>
    </main>
  );
}

function Lobby({
  detail,
  backHref,
  devices,
  onDevices,
  onDetail,
  onJoin,
  onStart,
  joining,
  error,
}: {
  detail: ClassDetail;
  backHref: string;
  devices: { camera: boolean; microphone: boolean };
  onDevices: (d: { camera: boolean; microphone: boolean }) => void;
  onDetail: (d: ClassDetail) => void;
  onJoin: () => void;
  onStart: () => void;
  joining: boolean;
  error: string | null;
}) {
  const { viewer } = detail;
  const access = viewer.access;
  const host = viewer.role === "host";
  const permissions = access.allowed ? access.permissions : null;
  const needsConsent = !host && detail.mode === "premium" && viewer.recordingConsent === null;
  const upgrade = !access.allowed ? UPGRADE[access.reason] : undefined;
  const waitingMessage =
    !access.allowed && access.reason === "TOO_EARLY"
      ? `The class opens at ${formatDateTime(detail.joinOpensAt, detail.batch.timeZone)}.`
      : !access.allowed
        ? access.message
        : null;

  return (
    <main id="main-content" className="surface-tint min-h-dvh px-4 py-10">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <Link href={backHref} className="text-sm text-muted-foreground hover:underline">
          ← Back to classes
        </Link>
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <ModeBadge mode={detail.mode} />
            <StatusBadge status={detail.status} />
            {detail.recording.active && (
              <span className="rounded-full bg-destructive px-2 py-0.5 text-xs text-destructive-foreground">
                Recording
              </span>
            )}
          </div>
          <h1 className="text-title">{detail.title}</h1>
          <p className="text-muted-foreground">
            {detail.batch.name} ·{" "}
            {formatTimeRange(detail.startsAt, detail.endsAt, detail.batch.timeZone)}
            {detail.instructor && ` · with ${detail.instructor.name}`}
          </p>
        </header>

        <div className="grid gap-6 md:grid-cols-[1fr_18rem]">
          <section aria-label="Camera check" className="flex flex-col gap-3">
            {permissions?.canPublishCamera ? (
              <CameraPreview enabled={devices.camera} />
            ) : (
              <div className="grid aspect-video place-items-center rounded-xl bg-muted p-6 text-center text-sm text-muted-foreground">
                {permissions
                  ? "You’ll watch and listen in this class. Your camera and microphone stay off."
                  : "Your camera preview appears here when the class opens."}
              </div>
            )}
            {permissions && (permissions.canPublishCamera || permissions.canPublishMicrophone) && (
              <div className="flex flex-wrap gap-2">
                {permissions.canPublishCamera && (
                  <Button
                    type="button"
                    variant={devices.camera ? "secondary" : "outline"}
                    aria-pressed={devices.camera}
                    onClick={() => onDevices({ ...devices, camera: !devices.camera })}
                  >
                    {devices.camera ? (
                      <Video aria-hidden="true" />
                    ) : (
                      <VideoOff aria-hidden="true" />
                    )}
                    Camera {devices.camera ? "on" : "off"}
                  </Button>
                )}
                {permissions.canPublishMicrophone && (
                  <Button
                    type="button"
                    variant={devices.microphone ? "secondary" : "outline"}
                    aria-pressed={devices.microphone}
                    onClick={() => onDevices({ ...devices, microphone: !devices.microphone })}
                  >
                    {devices.microphone ? (
                      <Mic aria-hidden="true" />
                    ) : (
                      <MicOff aria-hidden="true" />
                    )}
                    Microphone {devices.microphone ? "on" : "off"}
                  </Button>
                )}
              </div>
            )}
          </section>

          <section aria-label="Join" className="flex flex-col gap-4 rounded-xl border bg-card p-5">
            {needsConsent || (!host && detail.mode === "premium") ? (
              <Consent detail={detail} onDetail={onDetail} />
            ) : null}
            {waitingMessage && (
              <p className="flex items-start gap-2 text-sm" role="status">
                <CalendarClock aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                {waitingMessage}
              </p>
            )}
            {permissions && !host && access.allowed && access.limitedBy === "ADDON_REQUIRED" && (
              <p className="text-sm text-muted-foreground">
                You’ll join as a viewer. Interactive members can turn on their camera and
                microphone.
              </p>
            )}
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            {host && viewer.canStart && (
              <Button onClick={onStart} disabled={joining}>
                {detail.status === "completed" ? "Reopen class" : "Start class"}
              </Button>
            )}
            {access.allowed && (
              <Button onClick={onJoin} disabled={joining || needsConsent}>
                {joining ? "Joining…" : host ? "Enter as host" : "Join class"}
              </Button>
            )}
            {upgrade && (
              <Button asChild>
                <Link href={upgrade.href}>{upgrade.cta}</Link>
              </Button>
            )}
            {!access.allowed && !viewer.canStart && access.reason === "NOT_STARTED" && (
              <p className="text-xs text-muted-foreground">
                This page checks again every few seconds.
              </p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}

function Consent({
  detail,
  onDetail,
}: {
  detail: ClassDetail;
  onDetail: (d: ClassDetail) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const consent = detail.viewer.recordingConsent;
  async function decide(granted: boolean) {
    setBusy(true);
    setError(null);
    try {
      onDetail(await api.classes.setRecordingConsent(detail.id, granted));
    } catch (e) {
      setError(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <fieldset className="flex flex-col gap-2 text-sm">
      <legend className="font-medium">Recording</legend>
      <p className="text-muted-foreground">
        Premium classes may be recorded for members with recording access. Recordings are stored
        privately. If you don’t agree, you can still watch, but others won’t see you and you won’t
        be recorded while a recording runs.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant={consent === "granted" ? "default" : "outline"}
          aria-pressed={consent === "granted"}
          disabled={busy}
          onClick={() => void decide(true)}
        >
          I agree to be recorded
        </Button>
        <Button
          type="button"
          size="sm"
          variant={consent === "declined" ? "default" : "outline"}
          aria-pressed={consent === "declined"}
          disabled={busy}
          onClick={() => void decide(false)}
        >
          Don’t record me
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Local camera preview before joining; the track is stopped when the preview goes away. */
function CameraPreview({ enabled }: { enabled: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let track: LocalVideoTrack | null = null;
    let cancelled = false;
    createLocalVideoTrack()
      .then((t) => {
        if (cancelled) {
          t.stop();
          return;
        }
        track = t;
        if (video.current) t.attach(video.current);
        setError(null);
      })
      .catch((e: unknown) => {
        setError(
          e instanceof Error && e.name === "NotAllowedError"
            ? "Your browser blocked the camera. Allow it in the site settings."
            : "We couldn’t start your camera.",
        );
      });
    return () => {
      cancelled = true;
      track?.stop();
    };
  }, [enabled]);
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-foreground">
      <video
        ref={video}
        muted
        playsInline
        aria-label="Your camera preview"
        className={cn("size-full -scale-x-100 object-cover", (!enabled || error) && "invisible")}
      />
      {(!enabled || error) && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-background/80">
          {error ?? "Camera off"}
        </p>
      )}
    </div>
  );
}
