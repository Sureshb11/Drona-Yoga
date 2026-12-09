"use client";

import {
  SUBSCRIPTION_STATUSES,
  type AdminAddon,
  type AdminPlan,
  type AdminSubscriptionItem,
  type AdminUser,
  type SubscriptionStatus,
} from "@repo/contracts";
import { Gift, Repeat, Search } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { selectClass } from "@/components/batches/batch-directory";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatDate, humanize } from "@/lib/format";

function ExtendForm({ item, onDone }: { item: AdminSubscriptionItem; onDone: () => void }) {
  const [days, setDays] = useState("7");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const newEnd = new Date(Date.parse(item.endsAt) + (Number(days) || 0) * 86_400_000).toISOString();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api.adminBilling.extend(item.id, { days: Number(days), reason: reason.trim() });
      onDone();
    } catch (e) {
      setMessage(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 px-4 pb-6 text-sm">
      <p>
        {item.student.name}: {item.name}, {formatDate(item.startsAt)} to {formatDate(item.endsAt)}{" "}
        <StatusBadge status={item.status} />
      </p>
      <label className="flex flex-col gap-1.5 font-medium">
        Days to add
        <Input
          type="number"
          min={1}
          max={365}
          value={days}
          onChange={(e) => setDays(e.target.value)}
          required
        />
        <span className="text-xs font-normal text-muted-foreground">
          New end date: {formatDate(newEnd)}. Add-ons that end with this plan, and renewals stacked
          after it, move by the same number of days.
        </span>
      </label>
      <label className="flex flex-col gap-1.5 font-medium">
        Reason
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Classes missed during the outage on 3 Dec"
          required
          minLength={3}
        />
        <span className="text-xs font-normal text-muted-foreground">
          Recorded in the audit log.
        </span>
      </label>
      {message && (
        <p role="alert" className="text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" disabled={busy} className="self-start">
        Extend
      </Button>
    </form>
  );
}

function GrantForm({ onDone }: { onDone: () => void }) {
  const [search, setSearch] = useState("");
  const [students, setStudents] = useState<AdminUser[]>([]);
  const [student, setStudent] = useState<AdminUser | null>(null);
  const [plans, setPlans] = useState<AdminPlan[]>([]);
  const [addons, setAddons] = useState<AdminAddon[]>([]);
  const [planId, setPlanId] = useState("");
  const [months, setMonths] = useState("");
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([api.adminBilling.plans(), api.adminBilling.addons()]).then(([p, a]) => {
      setPlans(p);
      setAddons(a);
      setPlanId(p.find((x) => x.active)?.id ?? p[0]?.id ?? "");
    });
  }, []);

  async function find() {
    if (search.trim().length < 2) return;
    const page = await api.admin.listUsers({ q: search.trim(), role: "student", limit: 10 });
    setStudents(page.data);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!student) {
      setMessage("Choose a student first.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      await api.adminBilling.grant({
        studentId: student.id,
        planId,
        months: months ? Number(months) : undefined,
        addonIds,
        reason: reason.trim(),
      });
      onDone();
    } catch (e) {
      setMessage(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }

  const plan = plans.find((p) => p.id === planId);
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-4 px-4 pb-6 text-sm">
      <div className="flex flex-col gap-1.5 font-medium">
        Student
        {student ? (
          <p className="flex items-center justify-between gap-2 rounded-md border p-2 font-normal">
            {student.name} ({student.email})
            <Button type="button" variant="ghost" size="sm" onClick={() => setStudent(null)}>
              Change
            </Button>
          </p>
        ) : (
          <>
            <span className="flex gap-2">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Name or email"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void find();
                  }
                }}
              />
              <Button type="button" variant="outline" onClick={() => void find()}>
                Find
              </Button>
            </span>
            <ul className="flex flex-col gap-1 font-normal">
              {students.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="w-full rounded-md p-2 text-left hover:bg-muted"
                    onClick={() => setStudent(s)}
                  >
                    {s.name} <span className="text-muted-foreground">{s.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <label className="flex flex-col gap-1.5 font-medium">
        Plan
        <select className={selectClass} value={planId} onChange={(e) => setPlanId(e.target.value)}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.durationMonths} mo){p.active ? "" : ", off sale"}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1.5 font-medium">
        Months
        <Input
          type="number"
          min={1}
          max={36}
          value={months}
          onChange={(e) => setMonths(e.target.value)}
          placeholder={plan ? String(plan.durationMonths) : ""}
        />
        <span className="text-xs font-normal text-muted-foreground">
          Leave empty for the plan&apos;s own term. Starts now, or after the student&apos;s paid
          time.
        </span>
      </label>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-medium">Add-ons</legend>
        {addons
          .filter((a) => !plan?.entitlements.includes(a.entitlement))
          .map((a) => (
            <label key={a.id} className="flex items-center gap-2">
              <Checkbox
                checked={addonIds.includes(a.id)}
                onCheckedChange={(v) =>
                  setAddonIds((ids) =>
                    v === true ? [...ids, a.id] : ids.filter((id) => id !== a.id),
                  )
                }
              />
              {a.name}
            </label>
          ))}
      </fieldset>
      <label className="flex flex-col gap-1.5 font-medium">
        Reason
        <Input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="e.g. Scholarship, staff family, service credit"
          required
          minLength={3}
        />
        <span className="text-xs font-normal text-muted-foreground">
          Recorded in the audit log.
        </span>
      </label>
      {message && (
        <p role="alert" className="text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" disabled={busy || !planId} className="self-start">
        Grant without payment
      </Button>
    </form>
  );
}

/** /admin/subscriptions: plan and add-on periods, extensions and complimentary grants. */
export function SubscriptionsAdmin() {
  const [rows, setRows] = useState<AdminSubscriptionItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<SubscriptionStatus | "">("");
  const [kind, setKind] = useState<"plan" | "addon" | "">("");
  const [expiring, setExpiring] = useState(false);
  const [extending, setExtending] = useState<AdminSubscriptionItem | null>(null);
  const [granting, setGranting] = useState(false);

  const [version, setVersion] = useState(0);
  const reload = () => setVersion((v) => v + 1);

  const fetchPage = useCallback(
    (more?: string) =>
      api.adminBilling.subscriptions({
        q: query || undefined,
        status: status || undefined,
        kind: kind || undefined,
        expiringWithinDays: expiring ? 30 : undefined,
        limit: 25,
        cursor: more,
      }),
    [query, status, kind, expiring],
  );
  useEffect(() => {
    let live = true;
    fetchPage()
      .then((page) => {
        if (!live) return;
        setRows(page.data);
        setCursor(page.page.nextCursor);
        setError(null);
      })
      .catch((e: unknown) => live && setError(toFormFailure(e).message));
    return () => {
      live = false;
    };
  }, [fetchPage, version]);

  function loadMore(more: string) {
    fetchPage(more)
      .then((page) => {
        setRows((current) => [...(current ?? []), ...page.data]);
        setCursor(page.page.nextCursor);
      })
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Search
            <span className="flex gap-2">
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Student, plan or add-on"
                className="w-60"
              />
              <Button type="submit" variant="outline" size="icon" aria-label="Search">
                <Search aria-hidden="true" />
              </Button>
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Status
            <select
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as SubscriptionStatus | "")}
            >
              <option value="">All statuses</option>
              {SUBSCRIPTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Type
            <select
              className={selectClass}
              value={kind}
              onChange={(e) => setKind(e.target.value as "plan" | "addon" | "")}
            >
              <option value="">Plans and add-ons</option>
              <option value="plan">Plans</option>
              <option value="addon">Add-ons</option>
            </select>
          </label>
          <label className="flex h-9 items-center gap-2 text-sm font-medium">
            <Checkbox checked={expiring} onCheckedChange={(v) => setExpiring(v === true)} />
            Expiring in 30 days
          </label>
        </form>
        <Button onClick={() => setGranting(true)}>
          <Gift aria-hidden="true" /> Grant complimentary
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!rows && !error && <Skeleton className="h-64 w-full" />}
      {rows?.length === 0 && (
        <EmptyState
          icon={Repeat}
          title="No subscriptions found"
          description="Try another search or filter."
        />
      )}
      {rows && rows.length > 0 && (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">Subscription items, newest first</caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Student</TableHead>
                  <TableHead>Plan or add-on</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Source</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="pr-6">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="pl-6">
                      <p className="font-medium">{s.student.name}</p>
                      <p className="text-xs text-muted-foreground">{s.student.email}</p>
                    </TableCell>
                    <TableCell>
                      {s.name}
                      <span className="block text-xs text-muted-foreground">
                        {s.kind === "plan" ? "Base plan" : "Add-on"}
                      </span>
                    </TableCell>
                    <TableCell className="text-sm whitespace-nowrap">
                      {formatDate(s.startsAt)} to {formatDate(s.endsAt)}
                    </TableCell>
                    <TableCell>{humanize(s.source)}</TableCell>
                    <TableCell>
                      <StatusBadge status={s.status} />
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      {s.kind === "plan" && ["active", "grace", "expired"].includes(s.status) && (
                        <Button variant="ghost" size="sm" onClick={() => setExtending(s)}>
                          Extend
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
      {cursor && (
        <Button variant="outline" className="self-center" onClick={() => loadMore(cursor)}>
          Load more
        </Button>
      )}
      <Sheet open={extending !== null} onOpenChange={(open) => !open && setExtending(null)}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Extend membership</SheetTitle>
            <SheetDescription>
              Adds days without a payment. Audit logged with your reason.
            </SheetDescription>
          </SheetHeader>
          {extending && (
            <ExtendForm
              key={extending.id}
              item={extending}
              onDone={() => {
                setExtending(null);
                reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
      <Sheet open={granting} onOpenChange={setGranting}>
        <SheetContent className="overflow-y-auto sm:max-w-md">
          <SheetHeader>
            <SheetTitle>Grant a complimentary membership</SheetTitle>
            <SheetDescription>
              A plan (and add-ons) with no payment. Audit logged with your reason.
            </SheetDescription>
          </SheetHeader>
          {granting && (
            <GrantForm
              onDone={() => {
                setGranting(false);
                reload();
              }}
            />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
