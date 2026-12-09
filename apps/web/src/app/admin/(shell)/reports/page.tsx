import type { Metadata } from "next";
import { CalendarCheck, CalendarX, Percent, Users } from "lucide-react";
import { SubscriptionReportView } from "@/components/billing/admin/subscription-report";
import { BarList } from "@/components/charts/bar-list";
import { ColumnChart } from "@/components/charts/column-chart";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { formatPercent } from "@/lib/format";
import { getAdminReports } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";

export const metadata: Metadata = { title: "Reports" };

export default async function AdminReportsPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview();
  const r = await getAdminReports();
  const newStudents = r.newStudentsByMonth.reduce((s, m) => s + m.value, 0);
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Reports"
        description="Memberships, revenue and payments from live data; classes and attendance below."
      />
      <section aria-labelledby="subscriptions-heading" className="flex flex-col gap-4">
        <h2 id="subscriptions-heading" className="text-xl font-semibold">
          Subscriptions and revenue
        </h2>
        <SubscriptionReportView />
      </section>
      <section aria-labelledby="classes-heading" className="flex flex-col gap-4">
        <div>
          <h2 id="classes-heading" className="text-xl font-semibold">
            Classes and attendance
          </h2>
          <p className="text-sm text-muted-foreground">
            Preview data: these reports move to live data in roadmap Phase 7.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard
            icon={CalendarCheck}
            label="Classes delivered"
            value={String(r.sessionsDelivered)}
            hint="Past four weeks"
          />
          <StatCard
            icon={CalendarX}
            label="Classes cancelled"
            value={String(r.cancelledSessions)}
            hint="Past four weeks"
          />
          <StatCard
            icon={Percent}
            label="Overall attendance"
            value={formatPercent(r.overallAttendance.rate)}
            hint={`${r.overallAttendance.total} attendance records`}
          />
          <StatCard
            icon={Users}
            label="New students"
            value={String(newStudents)}
            hint="Last six months"
          />
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <SectionCard title="New students by month">
            <ColumnChart
              data={r.newStudentsByMonth}
              format="number"
              label="New student sign-ups per month"
            />
          </SectionCard>
          <SectionCard
            title="Attendance by batch"
            description="Past four weeks, partial counts as half"
          >
            <BarList
              data={r.attendanceByBatch.map((b) => ({ label: b.batch.name, value: b.rate }))}
              format="percent"
              label="Attendance rate by batch"
              max={100}
            />
          </SectionCard>
        </div>
      </section>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
