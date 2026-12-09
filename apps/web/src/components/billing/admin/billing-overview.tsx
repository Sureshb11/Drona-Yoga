"use client";

import type { AdminPayment, AdminSubscriptionItem, SubscriptionReport } from "@repo/contracts";
import { CalendarClock, IndianRupee, Users } from "lucide-react";
import { useEffect, useState } from "react";
import { BarList } from "@/components/charts/bar-list";
import { ColumnChart } from "@/components/charts/column-chart";
import { PersonCell } from "@/components/common/person-cell";
import { SectionCard } from "@/components/common/section-card";
import { StatCard } from "@/components/common/stat-card";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, formatMoney, formatRelativeTime } from "@/lib/format";

const MONTH = new Intl.DateTimeFormat("en-IN", { month: "short", timeZone: "UTC" });

/**
 * The admin dashboard's membership and revenue figures, from the live billing report.
 * `extraStat` fills the fourth stat slot with a figure the page owns.
 */
export function AdminBillingSummary({ extraStat }: { extraStat: React.ReactNode }) {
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
  const months = r.revenueByMonth.slice(-6);
  const thisMonth = months.at(-1);
  const lastMonth = months.at(-2);
  const net = (m?: SubscriptionReport["revenueByMonth"][number]) =>
    m ? m.capturedPaise - m.refundedPaise : 0;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          icon={Users}
          label="Active members"
          value={String(r.members.active)}
          hint={r.members.inGrace ? `${r.members.inGrace} more in grace` : "With a current plan"}
        />
        <StatCard
          icon={IndianRupee}
          label="Net revenue this month"
          value={formatMoney(net(thisMonth), r.currency)}
          hint={`Month to date · ${formatMoney(net(lastMonth), r.currency)} last month`}
        />
        <StatCard
          icon={CalendarClock}
          label="Renewals due in 7 days"
          value={String(r.members.expiringIn7Days)}
          hint="Plans ending without a renewal booked"
        />
        {extraStat}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <SectionCard
          title="Net revenue, last 6 months"
          link={{ href: "/admin/payments", label: "Payments" }}
        >
          <ColumnChart
            data={months.map((m) => ({
              label: MONTH.format(new Date(`${m.month}-01T00:00:00Z`)),
              value: m.capturedPaise - m.refundedPaise,
            }))}
            format="money"
            label="Captured revenue minus refunds, per month"
          />
        </SectionCard>
        <SectionCard
          title="Members by plan"
          link={{ href: "/admin/subscriptions", label: "Subscriptions" }}
        >
          <BarList
            data={r.plans.map((p) => ({ label: p.name, value: p.active }))}
            format="number"
            label="Active members by base plan"
          />
        </SectionCard>
      </div>
    </>
  );
}

/** Recent payments and plans ending soon, for the admin dashboard. */
export function AdminBillingActivity() {
  const [payments, setPayments] = useState<AdminPayment[] | null>(null);
  const [ending, setEnding] = useState<AdminSubscriptionItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => new Date());
  useEffect(() => {
    Promise.all([
      api.adminBilling.payments({ limit: 6 }),
      api.adminBilling.subscriptions({ kind: "plan", expiringWithinDays: 7, limit: 6 }),
    ])
      .then(([p, s]) => {
        setPayments(p.data);
        setEnding(s.data);
      })
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, []);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!payments || !ending) return <Skeleton className="h-96 w-full" />;
  return (
    <div className="flex flex-col gap-6">
      <SectionCard
        title="Recent payments"
        link={{ href: "/admin/payments", label: "All payments" }}
      >
        {payments.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payments yet.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {payments.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <PersonCell
                  name={p.student.name}
                  email={formatRelativeTime(p.createdAt, now)}
                  avatarUrl={null}
                />
                <div className="flex flex-col items-end gap-1">
                  <span className="font-medium tabular-nums">
                    {formatMoney(p.amountPaise, p.currency)}
                  </span>
                  <StatusBadge status={p.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
      <SectionCard
        title="Plans ending soon"
        link={{ href: "/admin/subscriptions", label: "Subscriptions" }}
      >
        {ending.length === 0 ? (
          <p className="text-sm text-muted-foreground">No plans end in the next 7 days.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {ending.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3">
                <PersonCell name={s.student.name} email={s.name} avatarUrl={null} />
                <span className="text-sm text-muted-foreground">{formatDate(s.endsAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}
