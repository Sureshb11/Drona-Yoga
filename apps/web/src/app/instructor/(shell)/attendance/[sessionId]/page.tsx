import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/common/page-header";
import { PersonCell } from "@/components/common/person-cell";
import { PlannedAction } from "@/components/common/planned-action";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate, formatDuration, formatTimeRange } from "@/lib/format";
import { getPersona, getSessionAttendance } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Class attendance" };

export default async function SessionAttendancePage({
  params,
}: PageProps<"/instructor/attendance/[sessionId]">) {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const { sessionId } = await params;
  const viewer = getPersona("instructor");
  const data = await getSessionAttendance(sessionId);
  if (!data) notFound();
  const { session, roster } = data;
  if (
    session.batch.primaryInstructorId !== viewer.id &&
    !session.batch.assistantInstructorIds.includes(viewer.id)
  )
    notFound();
  const minutes =
    (new Date(session.endsAt).getTime() - new Date(session.startsAt).getTime()) / 60_000;
  const recorded = roster.some((r) => r.record);

  return (
    <div className="flex flex-col gap-8">
      <Link
        href="/instructor/attendance"
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Attendance
      </Link>
      <PageHeader
        eyebrow={session.batch.name}
        title={session.title}
        description={`${formatDate(session.startsAt)} · ${formatTimeRange(session.startsAt, session.endsAt)} · ${formatDuration(minutes)}`}
        actions={
          <PlannedAction feature="classroom" variant="outline">
            Export
          </PlannedAction>
        }
      />
      <SectionCard
        title="Register"
        description={
          recorded
            ? "Connection time from the classroom."
            : "Attendance is recorded when the class ends."
        }
        contentClassName="p-0"
      >
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">Student</TableHead>
                <TableHead>Connected</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="pr-6">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {roster.map(({ student, record }) => (
                <TableRow key={student.id}>
                  <TableCell className="pl-6">
                    <PersonCell name={student.name} avatarUrl={student.avatarUrl} />
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {record
                      ? record.connectedMinutes
                        ? formatDuration(record.connectedMinutes)
                        : "Did not join"
                      : "Not recorded"}
                  </TableCell>
                  <TableCell>{record ? <StatusBadge status={record.status} /> : null}</TableCell>
                  <TableCell className="pr-6 text-right">
                    {record?.status === "absent" && (
                      <PlannedAction feature="classroom" size="sm" variant="ghost" hideLock>
                        Mark excused
                      </PlannedAction>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </SectionCard>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
