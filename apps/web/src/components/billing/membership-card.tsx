"use client";

import type { Membership } from "@repo/contracts";
import Link from "next/link";
import { useEffect, useState } from "react";
import { StatusBadge } from "@/components/common/status-badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, pluralize } from "@/lib/format";

/** Dashboard card: the signed-in student's membership, from GET /me/membership. */
export function MembershipCard() {
  const [membership, setMembership] = useState<Membership | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    api.billing
      .membership()
      .then(setMembership)
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return (
      <Card className="gap-3 p-6">
        <p className="text-sm text-muted-foreground">We couldn&apos;t load your membership.</p>
        <Button asChild variant="outline" size="sm" className="self-start">
          <Link href="/student/plans">Open membership</Link>
        </Button>
      </Card>
    );
  }
  if (!membership) return <Skeleton className="h-48 w-full" />;
  const { current, state } = membership;
  if (!current || state === "none" || state === "expired") {
    return (
      <Card className="gap-3 p-6">
        <h2 className="font-heading text-lg">
          {state === "expired" ? "Your membership has ended" : "No active membership"}
        </h2>
        <p className="text-sm text-muted-foreground">
          {state === "expired"
            ? `It ended on ${formatDate(current!.endsAt)}. Renew to rejoin your classes.`
            : "Choose a plan to join live classes."}
        </p>
        <Button asChild>
          <Link href="/student/plans">{state === "expired" ? "Renew" : "View plans"}</Link>
        </Button>
      </Card>
    );
  }
  const start = Date.parse(current.startsAt);
  const end = Date.parse(current.endsAt);
  const now = Date.parse(membership.serverTime);
  const used = Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
  return (
    <Card className="gap-4 p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Your membership</p>
          <h2 className="font-heading text-xl">{current.name}</h2>
        </div>
        <StatusBadge status={state} />
      </div>
      <div className="flex flex-col gap-2">
        <Progress value={used} aria-label="Membership period used" />
        <p className="text-sm text-muted-foreground">
          Expires on {formatDate(current.endsAt)}
          {membership.daysLeft !== null && ` (${pluralize(membership.daysLeft, "day")} left)`}
          {membership.upcoming.length > 0 && ", renewal paid"}
        </p>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {membership.addons.length === 0 ? (
          <span className="text-sm text-muted-foreground">No add-ons</span>
        ) : (
          membership.addons.map((a) => (
            <span
              key={a.id}
              className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-medium text-accent-foreground"
            >
              {a.name}
            </span>
          ))
        )}
      </div>
      <Button asChild variant="outline" size="sm" className="self-start">
        <Link href="/student/plans">Manage membership</Link>
      </Button>
    </Card>
  );
}
