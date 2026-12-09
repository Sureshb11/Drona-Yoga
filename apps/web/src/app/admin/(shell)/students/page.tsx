import type { Metadata } from "next";
import { FilterableTable } from "@/components/common/filterable-table";
import { PageHeader } from "@/components/common/page-header";
import { PersonCell } from "@/components/common/person-cell";
import { StatusBadge } from "@/components/common/status-badge";
import { formatDate, formatPercent, humanize } from "@/lib/format";
import { listStudentsAdmin } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Students" };

export default async function AdminStudentsPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const students = (await listStudentsAdmin()).sort((a, b) =>
    a.student.name.localeCompare(b.student.name),
  );
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Students" description="Members, their plans, batches and attendance." />
      <FilterableTable
        caption="Students"
        searchPlaceholder="Search by name, email or city"
        columns={[
          { header: "Student" },
          { header: "City" },
          { header: "Plan" },
          { header: "Ends" },
          { header: "Batches", className: "text-right" },
          { header: "Attendance", className: "text-right" },
          { header: "Account" },
        ]}
        facets={[
          {
            key: "membership",
            label: "Memberships",
            options: ["active", "grace", "expired", "none"].map((s) => ({
              value: s,
              label: humanize(s),
            })),
          },
          {
            key: "level",
            label: "Levels",
            options: ["beginner", "intermediate", "advanced"].map((s) => ({
              value: s,
              label: humanize(s),
            })),
          },
        ]}
        rows={students.map(({ student, membership, batchCount, attendance }) => ({
          id: student.id,
          search: `${student.name} ${student.email} ${student.city ?? ""}`.toLowerCase(),
          facets: {
            membership: membership.base?.subscription.status ?? "none",
            level: student.experienceLevel,
          },
          cells: [
            <PersonCell
              key="p"
              name={student.name}
              email={student.email}
              avatarUrl={student.avatarUrl}
            />,
            student.city ?? (
              <span key="c" className="text-muted-foreground">
                Not given
              </span>
            ),
            membership.base ? (
              <div key="m" className="flex flex-col gap-1">
                <span className="text-sm">
                  {membership.base.plan.name}
                  {membership.addons.length
                    ? ` + ${membership.addons.length} add-on${membership.addons.length > 1 ? "s" : ""}`
                    : ""}
                </span>
                <StatusBadge status={membership.base.subscription.status} />
              </div>
            ) : (
              <span key="m" className="text-sm text-muted-foreground">
                No plan
              </span>
            ),
            <span key="e" className="whitespace-nowrap">
              {membership.base ? formatDate(membership.base.subscription.endsAt) : ""}
            </span>,
            <span key="b" className="tabular-nums">
              {batchCount}
            </span>,
            <span key="a" className="tabular-nums">
              {attendance.total ? formatPercent(attendance.rate) : "None"}
            </span>,
            <StatusBadge key="s" status={student.status} />,
          ],
        }))}
      />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
