"use client";

import type { BatchStatus, BatchSummary, CreateBatchRequest } from "@repo/contracts";
import { Layers, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { ModeBadge } from "@/components/common/mode-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatClockTime, formatDateTime, formatWeekdays } from "@/lib/format";

const STATUSES: Array<{ value: BatchStatus | ""; label: string }> = [
  { value: "", label: "All statuses" },
  { value: "active", label: "Active" },
  { value: "draft", label: "Draft" },
  { value: "archived", label: "Archived" },
];

export const selectClass =
  "h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none";

/** Batches the caller can see (scoped by the server), with search, status filter and paging. */
export function BatchDirectory({ hrefBase, canCreate }: { hrefBase: string; canCreate: boolean }) {
  const [batches, setBatches] = useState<BatchSummary[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<BatchStatus | "">("");
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const router = useRouter();

  const load = useCallback(
    async (more?: string) => {
      try {
        const page = await api.batches.list({
          q: q.trim() || undefined,
          status: status || undefined,
          cursor: more,
        });
        setBatches((current) => (more ? [...(current ?? []), ...page.data] : page.data));
        setCursor(page.page.nextCursor);
        setError(null);
      } catch (e) {
        setError(toFormFailure(e).message);
      }
    },
    [q, status],
  );

  useEffect(() => {
    const timer = setTimeout(() => void load(), 250);
    return () => clearTimeout(timer);
  }, [load]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          aria-label="Search batches"
          placeholder="Search batches"
          className="w-full sm:w-72"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Status"
          className={selectClass}
          value={status}
          onChange={(e) => setStatus(e.target.value as BatchStatus | "")}
        >
          {STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        {canCreate && !creating && (
          <Button className="sm:ml-auto" onClick={() => setCreating(true)}>
            <Plus aria-hidden="true" /> New batch
          </Button>
        )}
      </div>
      {creating && (
        <CreateBatchForm
          onCancel={() => setCreating(false)}
          onCreated={(batch) => {
            setCreating(false);
            router.push(`${hrefBase}/${batch.id}`);
          }}
        />
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!batches && !error && <Skeleton className="h-40 w-full" />}
      {batches?.length === 0 && (
        <Card className="p-8">
          <EmptyState
            icon={Layers}
            title="No batches found"
            description="Try another search or status."
          />
        </Card>
      )}
      {batches && batches.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-2">
          {batches.map((b) => (
            <li key={b.id}>
              <Link
                href={`${hrefBase}/${b.id}`}
                className="flex h-full flex-col gap-3 rounded-xl border bg-card p-5 transition-colors hover:bg-muted/40"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-heading text-lg font-medium">{b.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {b.primaryInstructor?.name ?? "No instructor yet"}
                      {b.assistantInstructors.length > 0 &&
                        ` + ${b.assistantInstructors.length} assistant${b.assistantInstructors.length > 1 ? "s" : ""}`}
                    </p>
                  </div>
                  <StatusBadge status={b.status} />
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <ModeBadge mode={b.defaultMode} />
                  {b.schedules.map((s) => (
                    <span key={s.id} className="text-muted-foreground">
                      {formatWeekdays(s.weekdays)} · {formatClockTime(s.startTime)}
                    </span>
                  ))}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {b.activeStudents}/{b.capacity} students
                  </span>
                  <Progress
                    value={(b.activeStudents / b.capacity) * 100}
                    aria-label={`${b.activeStudents} of ${b.capacity} places filled`}
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Next class:{" "}
                  {b.nextSession
                    ? formatDateTime(b.nextSession.startsAt, b.timeZone)
                    : "none scheduled"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {cursor && (
        <Button variant="outline" className="self-center" onClick={() => void load(cursor)}>
          Load more
        </Button>
      )}
    </div>
  );
}

function CreateBatchForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (batch: BatchSummary) => void;
}) {
  const [form, setForm] = useState({
    name: "",
    description: "",
    capacity: "20",
    defaultMode: "regular" as CreateBatchRequest["defaultMode"],
    status: "draft" as "draft" | "active",
    timeZone: "Asia/Kolkata",
  });
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit() {
    setBusy(true);
    setMessage(null);
    setErrors({});
    try {
      onCreated(
        await api.batches.create({
          name: form.name,
          description: form.description,
          capacity: Number(form.capacity),
          defaultMode: form.defaultMode,
          status: form.status,
          timeZone: form.timeZone,
        }),
      );
    } catch (e) {
      const failure = toFormFailure(e);
      setMessage(failure.message);
      setErrors(failure.fieldErrors);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="p-5">
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <h2 className="font-heading text-lg font-medium sm:col-span-2">New batch</h2>
        <Field label="Name" error={errors.name} className="sm:col-span-2">
          <Input
            required
            minLength={2}
            maxLength={80}
            value={form.name}
            onChange={(e) => set("name")(e.target.value)}
          />
        </Field>
        <Field label="Description" error={errors.description} className="sm:col-span-2">
          <Textarea
            rows={2}
            maxLength={1000}
            value={form.description}
            onChange={(e) => set("description")(e.target.value)}
          />
        </Field>
        <Field label="Capacity" error={errors.capacity}>
          <Input
            type="number"
            min={1}
            max={500}
            required
            value={form.capacity}
            onChange={(e) => set("capacity")(e.target.value)}
          />
        </Field>
        <Field label="Time zone" error={errors.timeZone}>
          <Input required value={form.timeZone} onChange={(e) => set("timeZone")(e.target.value)} />
        </Field>
        <Field label="Classroom mode" error={errors.defaultMode}>
          <select
            className={selectClass}
            value={form.defaultMode}
            onChange={(e) => set("defaultMode")(e.target.value)}
          >
            <option value="regular">Regular</option>
            <option value="interactive">Interactive</option>
            <option value="premium">Premium</option>
          </select>
        </Field>
        <Field label="Status" error={errors.status}>
          <select
            className={selectClass}
            value={form.status}
            onChange={(e) => set("status")(e.target.value)}
          >
            <option value="draft">Draft (hidden from students)</option>
            <option value="active">Active</option>
          </select>
        </Field>
        {message && <p className="text-sm text-destructive sm:col-span-2">{message}</p>}
        <div className="flex justify-end gap-2 sm:col-span-2">
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            Create batch
          </Button>
        </div>
      </form>
    </Card>
  );
}

export function Field({
  label,
  error,
  className,
  children,
}: {
  label: string;
  error?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm font-medium ${className ?? ""}`}>
      {label}
      {children}
      {error && <span className="text-xs font-normal text-destructive">{error}</span>}
    </label>
  );
}
