"use client";

import type { SubscriptionReport } from "@repo/contracts";
import { AlertTriangle, CalendarClock, IndianRupee, Users } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BarList } from "@/components/charts/bar-list";
import { ColumnChart } from "@/components/charts/column-chart";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { toFormFailure } from "@/components/forms/api-error";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatMoney, humanize } from "@/lib/format";

const MONTH = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "2-digit",
  timeZone: "UTC",
});

/** Live subscription report from GET /admin/reports/subscriptions. */
export function SubscriptionReportView() {
  const [report, setReport] = useState<SubscriptionReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api.adminBilling
      .report()
      .then(setReport)
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!report) return <Skeleton className="h-96 w-full" />;
  const r = report;
  const net = r.last30Days.capturedPaise - r.last30Days.refundedPaise;
  const yearNet = r.revenueByMonth.reduce((s, m) => s + m.capturedPaise - m.refundedPaise, 0);

  return (
    <div className="flex flex-col gap-6">
      {r.needsReview > 0 && (
        <p className="flex items-center gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning">
          <AlertTriangle aria-hidden="true" className="size-4" />
          {r.needsReview} payment{r.needsReview === 1 ? " needs" : "s need"} review (refund due,
          duplicate or partial refund).{" "}
          <Link href="/admin/payments?review=1" className="font-medium underline">
            Open payments
          </Link>
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Users}
          label="Active members"
          value={String(r.members.active)}
          hint={r.members.inGrace ? `${r.members.inGrace} more in grace` : "With a current plan"}
        />
        <StatCard
          icon={CalendarClock}
          label="Expiring soon"
          value={String(r.members.expiringIn7Days)}
          hint={`In 7 days, without a renewal (${r.members.expiringIn30Days} in 30 days)`}
        />
        <StatCard
          icon={IndianRupee}
          label="Net revenue, 30 days"
          value={formatMoney(net, r.currency)}
          hint={`${formatMoney(r.last30Days.refundedPaise, r.currency)} refunded`}
        />
        <StatCard
          icon={Users}
          label="New and renewing, 30 days"
          value={`${r.last30Days.newMembers} + ${r.last30Days.renewals}`}
          hint={`${r.last30Days.addonPurchases} add-on purchases · ${r.members.lapsedLast30Days} lapsed`}
        />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <SectionCard
          title="Net revenue by month"
          description={`${formatMoney(yearNet, r.currency)} in the last 12 months, captured minus refunds`}
        >
          <ColumnChart
            data={r.revenueByMonth.map((m) => ({
              label: MONTH.format(new Date(`${m.month}-01T00:00:00Z`)),
              value: m.capturedPaise - m.refundedPaise,
            }))}
            format="money"
            label="Net revenue per month"
          />
        </SectionCard>
        <SectionCard title="Members by plan" description="Students with a current plan">
          <BarList
            data={r.plans.map((p) => ({ label: p.name, value: p.active }))}
            format="number"
            label="Members by plan"
          />
        </SectionCard>
        <SectionCard title="Add-ons held" description="Students with a current add-on">
          <BarList
            data={r.addons.map((a) => ({ label: a.name, value: a.active }))}
            format="number"
            label="Students holding each add-on"
          />
        </SectionCard>
        <SectionCard title="Payments, last 30 days" description="By status, from verified events">
          <BarList
            data={Object.entries(r.last30Days.payments).map(([status, n]) => ({
              label: humanize(status),
              value: n,
            }))}
            format="number"
            label="Payments by status in the last 30 days"
          />
        </SectionCard>
      </div>
    </div>
  );
}
