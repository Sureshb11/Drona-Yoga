import Link from "next/link";
import { Clock, Lock, Video } from "lucide-react";
import type { ClassroomAccess, ClassSession } from "@repo/contracts";
import { ModeBadge } from "@/components/common/mode-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { formatDuration, formatRelativeDay, formatTimeRange } from "@/lib/format";
import { cn } from "@/lib/utils";

interface ClassRowProps {
  session: ClassSession & {
    batch: { name: string; timezone: string };
    instructor?: { name: string };
  };
  now: Date;
  /** Link to the classroom (student live view or instructor host view). */
  roomHref?: string;
  access?: ClassroomAccess;
  showBatch?: boolean;
  className?: string;
}

const ACCESS_MESSAGE: Record<string, { text: string; href: string; cta: string }> = {
  ADDON_REQUIRED: {
    text: "Premium add-on required",
    href: "/student/plans/add-ons",
    cta: "View add-ons",
  },
  SUBSCRIPTION_REQUIRED: { text: "Membership required", href: "/student/plans", cta: "View plans" },
  NOT_ENROLLED: { text: "Not enrolled in this batch", href: "/student/batches", cta: "My batches" },
};

/** One scheduled class: when, what, mode, and the right next action for the viewer. */
export function ClassRow({
  session,
  now,
  roomHref,
  access,
  showBatch = true,
  className,
}: ClassRowProps) {
  const start = new Date(session.startsAt);
  const minutes = (new Date(session.endsAt).getTime() - start.getTime()) / 60_000;
  const tz = session.batch.timezone;
  const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", timeZone: tz }).format(start);
  const month = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: tz }).format(start);
  const live = session.status === "live";
  const cancelled = session.status === "cancelled";
  const startsSoon =
    !cancelled && start.getTime() - now.getTime() < 15 * 60_000 && !live && start > now;
  const blocked = access && !access.allowed ? ACCESS_MESSAGE[access.reason] : undefined;

  // Container query: the row lays out by its own width, so it works in narrow dashboard columns.
  return (
    <div className="@container">
      <div
        className={cn(
          "flex flex-col gap-4 rounded-xl border bg-card p-4 @xl:flex-row @xl:items-center",
          live && "border-destructive/40 ring-1 ring-destructive/20",
          cancelled && "opacity-70",
          className,
        )}
      >
        <div className="flex min-w-0 items-center gap-4 @xl:flex-1">
          <div
            className="grid size-14 shrink-0 place-items-center rounded-lg bg-accent text-center text-accent-foreground"
            aria-hidden="true"
          >
            <div>
              <p className="text-lg leading-none font-semibold">{day}</p>
              <p className="text-xs uppercase">{month}</p>
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className={cn("font-medium", cancelled && "line-through")}>{session.title}</p>
              {(live || cancelled) && <StatusBadge status={session.status} />}
            </div>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              <span>{formatRelativeDay(session.startsAt, now, tz)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock aria-hidden="true" className="size-3.5" />
                {formatTimeRange(session.startsAt, session.endsAt, tz)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{formatDuration(minutes)}</span>
            </p>
            {showBatch && (
              <p className="truncate text-sm text-muted-foreground">
                {session.batch.name}
                {session.instructor && ` with ${session.instructor.name}`}
              </p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 @xl:shrink-0 @xl:justify-end">
          <ModeBadge mode={session.mode} />
          {!cancelled && blocked && (
            <Button asChild variant="outline" size="sm">
              <Link href={blocked.href}>
                <Lock aria-hidden="true" />
                {blocked.text}
              </Link>
            </Button>
          )}
          {!cancelled && !blocked && roomHref && session.status !== "completed" && (
            <Button asChild size="sm" variant={live || startsSoon ? "default" : "outline"}>
              <Link href={roomHref}>
                <Video aria-hidden="true" />
                {live ? "Join now" : "Open classroom"}
              </Link>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
