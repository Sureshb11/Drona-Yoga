import type { Metadata } from "next";
import Link from "next/link";
import { UserPlus } from "lucide-react";
import {
  AdminBillingActivity,
  AdminBillingSummary,
} from "@/components/billing/admin/billing-overview";
import { PageHeader } from "@/components/common/page-header";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { ClassRow } from "@/components/domain/class-row";
import { Button } from "@/components/ui/button";
import { getAdminOverview } from "@/server/data/queries";
import { requireUiPreview } from "@/server/preview";
import { AREA_LIVE_HOME } from "@/lib/navigation";

export const metadata: Metadata = { title: "Admin dashboard" };

export default async function AdminDashboardPage() {
  // Still renders development data (server/data/queries.ts).
  requireUiPreview(AREA_LIVE_HOME.admin);
  const o = await getAdminOverview();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        eyebrow="Administration"
        title="Overview"
        description="Membership, revenue and classes at a glance."
        actions={
          <Button asChild variant="outline">
            <Link href="/admin/reports">View reports</Link>
          </Button>
        }
      />
      <AdminBillingSummary
        extraStat={
          <StatCard
            icon={UserPlus}
            label="Join requests"
            value={String(o.pendingRequests)}
            hint="Waiting for instructor review"
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard title="Next classes" link={{ href: "/admin/batches", label: "Batches" }}>
          <div className="flex flex-col gap-3">
            {o.upcoming.slice(0, 4).map((s) => (
              <ClassRow key={s.id} session={s} now={o.now} />
            ))}
          </div>
        </SectionCard>
        <AdminBillingActivity />
      </div>
    </div>
  );
}

// Behind the role gate in the area layout, which needs the session: not instant-validated.
export const instant = false;
