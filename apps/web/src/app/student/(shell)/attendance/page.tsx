import type { Metadata } from "next";
import { CalendarCheck, CircleSlash, Percent, TimerReset } from "lucide-react";
import { BarList } from "@/components/charts/bar-list";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDuration, formatPercent, formatTime } from "@/lib/format";
import { getPersona, getSettings, getStudentAttendance } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Attendance" };

export default async function StudentAttendancePage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const viewer = getPersona("student");
  const { records, summary, byBatch } = await getStudentAttendance(viewer.id);
  const threshold = getSettings().attendanceThresholdPercent;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Attendance"
        description={`Your record over the past four weeks. A class counts as attended when you're connected for at least ${threshold}% of it.`}
      />
      {records.length === 0 ? (
        <EmptyState
          icon={CalendarCheck}
          title="No attendance yet"
          description="Your attendance appears here after your first class."
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              icon={Percent}
              label="Attendance rate"
              value={formatPercent(summary.rate)}
              hint="Partial classes count as half"
            />
            <StatCard
              icon={CalendarCheck}
              label="Attended"
              value={String(summary.present)}
              hint="Full classes"
            />
            <StatCard
              icon={TimerReset}
              label="Partly attended"
              value={String(summary.partial)}
              hint={`Under ${threshold}% connected`}
            />
            <StatCard
              icon={CircleSlash}
              label="Missed"
              value={String(summary.absent)}
              hint={summary.excused ? `${summary.excused} excused` : "No excused absences"}
            />
          </div>
          <div className="grid gap-6 lg:grid-cols-[20rem_1fr]">
            <SectionCard title="By batch">
              <BarList
                data={byBatch.map((b) => ({
                  label: b.batch.name,
                  value: b.rate,
                  hint: `${b.present}/${b.total - b.excused}`,
                }))}
                format="percent"
                label="Attendance rate by batch"
                max={100}
              />
            </SectionCard>
            <SectionCard title="Class history" contentClassName="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="pl-6">Class</TableHead>
                      <TableHead>Date</TableHead>
                      <TableHead>Connected</TableHead>
                      <TableHead className="pr-6">Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {records.map((r) => (
                      <TableRow key={r.classSessionId}>
                        <TableCell className="pl-6">
                          <p className="font-medium">{r.session.title}</p>
                          <p className="text-xs text-muted-foreground">{r.session.batch.name}</p>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatDate(r.session.startsAt)}
                          <span className="block text-xs text-muted-foreground">
                            {formatTime(r.session.startsAt)}
                          </span>
                        </TableCell>
                        <TableCell>
                          {r.connectedMinutes > 0 ? formatDuration(r.connectedMinutes) : "None"}
                        </TableCell>
                        <TableCell className="pr-6">
                          <StatusBadge status={r.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </SectionCard>
          </div>
        </>
      )}
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
