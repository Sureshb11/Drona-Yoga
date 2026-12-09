import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import { FilterableTable } from "@/components/common/filterable-table";
import { PageHeader } from "@/components/common/page-header";
import { PersonCell } from "@/components/common/person-cell";
import { PlannedAction } from "@/components/common/planned-action";
import { StatusBadge } from "@/components/common/status-badge";
import { listInstructorsAdmin } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Instructors" };

export default async function AdminInstructorsPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const instructors = await listInstructorsAdmin();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Instructors"
        description="Teaching staff, their batches and recent load."
        actions={
          <PlannedAction feature="people">
            <UserPlus aria-hidden="true" />
            Invite instructor
          </PlannedAction>
        }
      />
      <FilterableTable
        caption="Instructors"
        searchPlaceholder="Search by name or specialty"
        columns={[
          { header: "Instructor" },
          { header: "Specialties" },
          { header: "Batches", className: "text-right" },
          { header: "Students", className: "text-right" },
          { header: "Classes, 30 days", className: "text-right" },
          { header: "Status" },
          { header: "Profile" },
        ]}
        facets={[
          {
            key: "status",
            label: "Statuses",
            options: [
              { value: "active", label: "Active" },
              { value: "invited", label: "Invited" },
            ],
          },
        ]}
        rows={instructors.map((i) => ({
          id: i.user.id,
          search: `${i.user.name} ${i.user.email} ${i.profile.specialties.join(" ")}`.toLowerCase(),
          facets: { status: i.user.status },
          cells: [
            <PersonCell
              key="p"
              name={i.user.name}
              email={i.profile.title}
              avatarUrl={i.user.avatarUrl}
            />,
            <span key="s" className="text-sm">
              {i.profile.specialties.slice(0, 2).join(", ")}
            </span>,
            <span key="b" className="tabular-nums">
              {i.batchCount}
            </span>,
            <span key="st" className="tabular-nums">
              {i.studentCount}
            </span>,
            <span key="c" className="tabular-nums">
              {i.sessionsLast30Days}
            </span>,
            <StatusBadge key="u" status={i.user.status} />,
            i.profile.featured ? (
              <Link
                key="l"
                href={`/instructors/${i.profile.slug}`}
                className="text-sm font-medium text-primary-strong hover:underline"
              >
                Public page
              </Link>
            ) : (
              <span key="l" className="text-sm text-muted-foreground">
                Not published
              </span>
            ),
          ],
        }))}
      />
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
