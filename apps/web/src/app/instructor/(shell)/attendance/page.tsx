import type { Metadata } from "next";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { ColumnChart } from "@/components/charts/column-chart";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatPercent, formatShortDate, formatTime } from "@/lib/format";
import { getPersona, getSettings, listInstructorSessions } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Attendance" };

export default async function InstructorAttendancePage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const viewer = getPersona("instructor");
  const sessions = (await listInstructorSessions(viewer.id, { days: 0, pastDays: 28 }))
    .filter((s) => s.status === "completed")
    .sort((a, b) => b.startsAt.localeCompare(a.startsAt));
  const threshold = getSettings().attendanceThresholdPercent;
  const chart = [...sessions]
    .reverse()
    .slice(-12)
    .map((s) => ({ label: formatShortDate(s.startsAt), value: s.attendance.rate }));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Attendance"
        description={`Recorded automatically from classroom connection time. A student is present after ${threshold}% of the class.`}
      />
      {sessions.length === 0 ? (
        <EmptyState icon={ClipboardList} title="No completed classes yet" />
      ) : (
        <>
          <SectionCard title="Attendance rate, last 12 classes">
            <ColumnChart data={chart} format="percent" label="Attendance rate per class" />
          </SectionCard>
          <SectionCard title="Completed classes, past four weeks" contentClassName="p-0">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Class</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead className="text-right">Present</TableHead>
                    <TableHead className="text-right">Partial</TableHead>
                    <TableHead className="text-right">Absent</TableHead>
                    <TableHead className="pr-6 text-right">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-6">
                        <Link
                          href={`/instructor/attendance/${s.id}`}
                          className="font-medium hover:underline"
                        >
                          {s.title}
                        </Link>
                        <p className="text-xs text-muted-foreground">{s.batch.name}</p>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {formatShortDate(s.startsAt)}{" "}
                        <span className="text-muted-foreground">{formatTime(s.startsAt)}</span>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.attendance.present}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.attendance.partial}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {s.attendance.absent}
                      </TableCell>
                      <TableCell className="pr-6 text-right font-medium tabular-nums">
                        {formatPercent(s.attendance.rate)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </SectionCard>
        </>
      )}
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
