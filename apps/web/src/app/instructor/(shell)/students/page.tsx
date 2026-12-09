import type { Metadata } from "next";
import { FilterableTable } from "@/components/common/filterable-table";
import { PageHeader } from "@/components/common/page-header";
import { PersonCell } from "@/components/common/person-cell";
import { StatusBadge } from "@/components/common/status-badge";
import { formatPercent, humanize } from "@/lib/format";
import { getPersona, listInstructorBatches, listInstructorStudents } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Student management" };

export default async function InstructorStudentsPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const viewer = getPersona("instructor");
  const [students, batches] = await Promise.all([
    listInstructorStudents(viewer.id),
    listInstructorBatches(viewer.id),
  ]);
  const sorted = [...students].sort((a, b) => a.student.name.localeCompare(b.student.name));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Students"
        description="Everyone enrolled in or requesting to join your batches."
      />
      <FilterableTable
        caption="Students in your batches"
        searchPlaceholder="Search by name, email or city"
        columns={[
          { header: "Student" },
          { header: "Batches" },
          { header: "Level" },
          { header: "Membership" },
          { header: "Attendance", className: "text-right" },
          { header: "Enrollment" },
        ]}
        facets={[
          {
            key: "batch",
            label: "Batches",
            options: batches.map((b) => ({ value: b.batch.id, label: b.batch.name })),
          },
          {
            key: "status",
            label: "Statuses",
            options: ["active", "requested", "removed"].map((s) => ({
              value: s,
              label: humanize(s),
            })),
          },
        ]}
        rows={sorted.map((s) => ({
          id: s.student.id,
          search: `${s.student.name} ${s.student.email} ${s.student.city ?? ""}`.toLowerCase(),
          facets: { batch: s.batches.map((b) => b.id), status: s.enrollmentStatus },
          cells: [
            <PersonCell
              key="p"
              name={s.student.name}
              email={s.student.email}
              avatarUrl={s.student.avatarUrl}
            />,
            <span key="b" className="text-sm">
              {s.batches.map((b) => b.name).join(", ")}
            </span>,
            humanize(s.student.experienceLevel),
            s.membership.base ? (
              <div key="m" className="flex flex-col gap-1">
                <StatusBadge status={s.membership.base.subscription.status} />
                <span className="text-xs text-muted-foreground">{s.membership.base.plan.name}</span>
              </div>
            ) : (
              <span key="m" className="text-sm text-muted-foreground">
                No plan
              </span>
            ),
            <span key="a" className="tabular-nums">
              {s.attendance.total ? formatPercent(s.attendance.rate) : "None"}
            </span>,
            <StatusBadge key="e" status={s.enrollmentStatus} />,
          ],
        }))}
      />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
