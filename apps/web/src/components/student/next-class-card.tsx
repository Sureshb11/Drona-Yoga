import Link from "next/link";
import { Clock, Lock, Video } from "lucide-react";
import { ModeBadge } from "@/components/common/mode-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { Button } from "@/components/ui/button";
import { formatRelativeDay, formatTimeRange } from "@/lib/format";
import type { StudentSessionView } from "@/server/data/queries";

function countdown(startsAt: string, now: Date) {
  const minutes = Math.round((new Date(startsAt).getTime() - now.getTime()) / 60_000);
  if (minutes <= 0) return "Started";
  if (minutes < 60) return `Starts in ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Starts in ${hours} h ${minutes % 60} min`;
  return `Starts in ${Math.round(hours / 24)} days`;
}

/** Hero card for the student's next (or live) class with the correct join action. */
export function NextClassCard({ session, now }: { session: StudentSessionView; now: Date }) {
  const live = session.status === "live";
  const tz = session.batch.timezone;
  return (
    <section
      aria-label="Next class"
      className="relative overflow-hidden rounded-2xl bg-primary p-6 text-primary-foreground sm:p-8"
    >
      <div
        className="pointer-events-none absolute -top-16 -right-16 size-64 rounded-full bg-primary-foreground/10"
        aria-hidden="true"
      />
      <div className="relative flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {live ? (
              <StatusBadge status="live" />
            ) : (
              <span className="rounded-full bg-primary-foreground/15 px-2.5 py-0.5 text-xs font-medium">
                {countdown(session.startsAt, now)}
              </span>
            )}
            <ModeBadge
              mode={session.mode}
              className="border-primary-foreground/30 bg-primary-foreground/15 text-primary-foreground"
            />
          </div>
          <h2 className="font-heading text-2xl sm:text-3xl">{session.title}</h2>
          <p className="flex flex-wrap items-center gap-x-2 text-primary-foreground/80">
            <span>{formatRelativeDay(session.startsAt, now, tz)}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock aria-hidden="true" className="size-4" />
              {formatTimeRange(session.startsAt, session.endsAt, tz)}
            </span>
          </p>
          <div className="flex items-center gap-2 text-sm">
            <UserAvatar
              name={session.instructor.name}
              src={session.instructor.avatarUrl}
              className="size-7"
              fallbackClassName="bg-primary-foreground text-primary-strong"
            />
            <span>
              {session.batch.name} with {session.instructor.name}
            </span>
          </div>
        </div>
        {session.access.allowed ? (
          <Button asChild size="lg" variant="secondary" className="rounded-full">
            <Link href={`/student/classes/${session.id}/live`}>
              <Video aria-hidden="true" />
              {live ? "Join class now" : "Open classroom"}
            </Link>
          </Button>
        ) : (
          <Button asChild size="lg" variant="secondary" className="rounded-full">
            <Link
              href={
                session.access.reason === "ADDON_REQUIRED"
                  ? "/student/plans/add-ons"
                  : "/student/plans"
              }
            >
              <Lock aria-hidden="true" />
              Unlock this class
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
