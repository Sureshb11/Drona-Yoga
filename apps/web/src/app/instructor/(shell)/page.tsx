import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, CalendarDays, Percent, UserPlus, Users } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { UserAvatar } from "@/components/common/user-avatar";
import { ClassRow } from "@/components/domain/class-row";
import { ModeBadge } from "@/components/common/mode-badge";
import { Button } from "@/components/ui/button";
import {
  DEFAULT_TIME_ZONE,
  dayKey,
  formatPercent,
  formatRelativeTime,
  pluralize,
} from "@/lib/format";
import { getInstructorHome, getPersona } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";
import { AREA_LIVE_HOME } from "@/lib/navigation";

export const metadata: Metadata = { title: "Instructor dashboard" };

export default async function InstructorDashboardPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview(AREA_LIVE_HOME.instructor);
  const viewer = getPersona("instructor");
  const home = await getInstructorHome(viewer.id);
  const today = dayKey(home.now.toISOString(), DEFAULT_TIME_ZONE);
  const upcoming = home.sessions.filter((s) => s.status === "live" || s.status === "scheduled");
  const todays = upcoming.filter((s) => dayKey(s.startsAt, s.batch.timezone) === today);
  const pastWeek = home.sessions.filter((s) => s.status === "completed");
  const weekRate = pastWeek.length
    ? pastWeek.reduce((sum, s) => sum + s.attendance.rate, 0) / pastWeek.length
    : 0;
  const activeStudents = home.students.filter((s) => s.enrollmentStatus === "active").length;
  const pending = home.batches.reduce((n, b) => n + b.pendingRequests, 0);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Instructor"
        title={`Namaste, ${viewer.name.split(" ")[0]}`}
        description={
          todays.length
            ? `You have ${pluralize(todays.length, "class", "classes")} today.`
            : "No classes on your schedule today."
        }
        actions={
          <Button asChild variant="outline">
            <Link href="/instructor/schedule">
              <CalendarDays aria-hidden="true" />
              Full schedule
            </Link>
          </Button>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={CalendarCheck}
          label="Classes in the next 7 days"
          value={String(upcoming.length)}
          hint={`${todays.length} today`}
        />
        <StatCard
          icon={Users}
          label="Active students"
          value={String(activeStudents)}
          hint={`Across ${pluralize(home.batches.length, "batch", "batches")}`}
        />
        <StatCard
          icon={Percent}
          label="Attendance, last 7 days"
          value={formatPercent(weekRate)}
          hint={`${pastWeek.length} classes taught`}
        />
        <StatCard
          icon={UserPlus}
          label="Join requests"
          value={String(pending)}
          hint={pending ? "Waiting for review" : "Nothing to review"}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <SectionCard
          title="Today and next"
          link={{ href: "/instructor/schedule", label: "Schedule" }}
        >
          {upcoming.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Nothing scheduled"
              description="Upcoming classes for your batches appear here."
            />
          ) : (
            <div className="flex flex-col gap-3">
              {upcoming.slice(0, 5).map((s) => (
                <ClassRow
                  key={s.id}
                  session={s}
                  now={home.now}
                  showBatch
                  roomHref={`/instructor/classes/${s.id}/host`}
                />
              ))}
            </div>
          )}
        </SectionCard>
        <div className="flex flex-col gap-6">
          <SectionCard title="My batches" link={{ href: "/instructor/batches", label: "All" }}>
            <ul className="flex flex-col gap-4">
              {home.batches.map((b) => (
                <li key={b.batch.id} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link
                      href={`/instructor/batches/${b.batch.id}`}
                      className="font-medium hover:underline"
                    >
                      {b.batch.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {b.role === "primary" ? "Lead" : "Assistant"} · {b.batch.enrolledCount}{" "}
                      students · {formatPercent(b.attendance.rate)} attendance
                    </p>
                  </div>
                  <ModeBadge mode={b.batch.defaultMode} />
                </li>
              ))}
            </ul>
          </SectionCard>
          <SectionCard
            title="Recent messages"
            link={{ href: "/instructor/messages", label: "Groups" }}
          >
            {home.recentMessages.length === 0 ? (
              <p className="text-sm text-muted-foreground">No new messages.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {home.recentMessages.map((m) => (
                  <li key={m.id} className="flex gap-3">
                    <UserAvatar name={m.author.name} src={m.author.avatarUrl} className="size-8" />
                    <div className="min-w-0">
                      <p className="text-sm">
                        <span className="font-medium">{m.author.name}</span>{" "}
                        <span className="text-muted-foreground">in {m.batch.name}</span>
                      </p>
                      <p className="line-clamp-2 text-sm text-muted-foreground">{m.body}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRelativeTime(m.createdAt, home.now)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
