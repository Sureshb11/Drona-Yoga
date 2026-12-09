import type { Metadata } from "next";
import Link from "next/link";
import { BellRing, CalendarCheck, CalendarDays, Layers, TrendingUp } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { AnnouncementList } from "@/components/domain/announcement-list";
import { ClassRow } from "@/components/domain/class-row";
import { NextClassCard } from "@/components/student/next-class-card";
import { MembershipCard } from "@/components/billing/membership-card";
import { Button } from "@/components/ui/button";
import { DEFAULT_TIME_ZONE, formatPercent, formatRelativeTime, pluralize } from "@/lib/format";
import { getPersona, getStudentHome } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";
import { AREA_LIVE_HOME } from "@/lib/navigation";

export const metadata: Metadata = { title: "Dashboard" };

function greeting(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-IN", {
      hour: "numeric",
      hourCycle: "h23",
      timeZone: DEFAULT_TIME_ZONE,
    }).format(now),
  );
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

export default async function StudentDashboardPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview(AREA_LIVE_HOME.student);
  const viewer = getPersona("student");
  const home = await getStudentHome(viewer.id);
  const [next, ...rest] = home.sessions;
  const unread = home.notifications.filter((n) => !n.readAt);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow={greeting(home.now)}
        title={`Welcome back, ${viewer.name.split(" ")[0]}`}
        description="Here's what's coming up in your practice this week."
      />

      {next ? (
        <NextClassCard session={next} now={home.now} />
      ) : (
        <EmptyState
          icon={CalendarDays}
          title="No classes in the next 7 days"
          description="Enroll in a batch to see your upcoming classes here."
          action={
            <Button asChild variant="outline">
              <Link href="/student/batches">View my batches</Link>
            </Button>
          }
        />
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          icon={CalendarCheck}
          label="Classes this week"
          value={String(home.sessions.length)}
          hint="Next 7 days"
        />
        <StatCard
          icon={TrendingUp}
          label="Attendance"
          value={formatPercent(home.attendance.rate)}
          hint={`${home.attendance.present} of ${home.attendance.total - home.attendance.excused} classes attended`}
        />
        <StatCard
          icon={Layers}
          label="Active batches"
          value={String(home.batches.length)}
          hint={home.batches.map((b) => b.batch.name.split(" ")[0]).join(", ")}
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <SectionCard
          title="Coming up"
          description="Your next classes across all batches"
          link={{ href: "/student/classes", label: "Full schedule" }}
        >
          {rest.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing else scheduled this week.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {rest.slice(0, 4).map((s) => (
                <ClassRow
                  key={s.id}
                  session={s}
                  now={home.now}
                  access={s.access}
                  roomHref={`/student/classes/${s.id}/live`}
                />
              ))}
            </div>
          )}
        </SectionCard>
        <div className="flex flex-col gap-6">
          <MembershipCard />
          <SectionCard
            title="Notifications"
            description={unread.length ? `${unread.length} unread` : "You're all caught up"}
          >
            {home.notifications.length === 0 ? (
              <p className="text-sm text-muted-foreground">No notifications yet.</p>
            ) : (
              <ul className="flex flex-col gap-4">
                {home.notifications.slice(0, 4).map((n) => (
                  <li key={n.id} className="flex gap-3">
                    <BellRing
                      aria-hidden="true"
                      className={
                        n.readAt
                          ? "mt-0.5 size-4 shrink-0 text-muted-foreground"
                          : "mt-0.5 size-4 shrink-0 text-primary-strong"
                      }
                    />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <p className="text-sm font-medium">
                        {n.href ? (
                          <Link href={n.href} className="hover:underline">
                            {n.title}
                          </Link>
                        ) : (
                          n.title
                        )}
                        {!n.readAt && <span className="sr-only"> (unread)</span>}
                      </p>
                      <p className="text-sm text-muted-foreground">{n.body}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatRelativeTime(n.createdAt, home.now)}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>

      <SectionCard
        title="Announcements"
        description={`Latest from your ${pluralize(home.batches.length, "batch", "batches")}`}
        link={{ href: "/student/messages", label: "Open groups" }}
      >
        <AnnouncementList announcements={home.announcements} now={home.now} showBatch />
      </SectionCard>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
