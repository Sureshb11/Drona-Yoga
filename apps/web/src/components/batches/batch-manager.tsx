"use client";

import type {
  AdminUser,
  BatchAttendance,
  BatchHistoryEntry,
  BatchMember,
  BatchSession,
  BatchSummary,
  UpdateBatchRequest,
} from "@repo/contracts";
import { ArrowLeft, MessagesSquare, UserMinus, UserPlus } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ModeBadge } from "@/components/common/mode-badge";
import { SectionCard } from "@/components/common/section-card";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import {
  formatClockTime,
  formatDate,
  formatDateTime,
  formatDuration,
  formatPercent,
  formatWeekdays,
  humanize,
} from "@/lib/format";
import { Field, selectClass } from "./batch-directory";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * One batch for admins, instructors and students. The server returns `viewerRole` and enforces
 * every change; this component only hides controls the viewer can't use.
 */
export function BatchManager({
  batchId,
  backHref,
  groupHref,
}: {
  batchId: string;
  backHref: string;
  groupHref: string;
}) {
  const [batch, setBatch] = useState<BatchSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      api.batches
        .get(batchId)
        .then(setBatch)
        .catch((e) => setError(toFormFailure(e).message)),
    [batchId],
  );
  useEffect(() => {
    void reload();
  }, [reload]);

  if (error && !batch) return <p className="text-sm text-destructive">{error}</p>;
  if (!batch) return <Skeleton className="h-96 w-full" />;
  const staff = batch.viewerRole !== "student";
  const admin = batch.viewerRole === "admin";

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={backHref}
        className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft aria-hidden="true" className="size-4" /> All batches
      </Link>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-heading text-2xl font-medium sm:text-3xl">{batch.name}</h1>
            <StatusBadge status={batch.status} />
            <ModeBadge mode={batch.defaultMode} />
          </div>
          {batch.description && (
            <p className="max-w-2xl text-sm text-muted-foreground">{batch.description}</p>
          )}
        </div>
        <Button asChild variant="outline">
          <Link href={groupHref}>
            <MessagesSquare aria-hidden="true" /> Group chat
          </Link>
        </Button>
      </div>
      <Tabs defaultValue="overview">
        <TabsList className="flex-wrap">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="students">{staff ? "Students" : "Members"}</TabsTrigger>
          <TabsTrigger value="schedule">Schedule</TabsTrigger>
          {staff && <TabsTrigger value="attendance">Attendance</TabsTrigger>}
          {staff && <TabsTrigger value="history">History</TabsTrigger>}
        </TabsList>
        <TabsContent value="overview" className="mt-4">
          <Overview batch={batch} onChange={setBatch} />
        </TabsContent>
        <TabsContent value="students" className="mt-4">
          <Roster batch={batch} canEnroll={admin} canRemove={staff} onChange={reload} />
        </TabsContent>
        <TabsContent value="schedule" className="mt-4">
          <Schedule batch={batch} canEdit={staff} onChange={reload} />
        </TabsContent>
        {staff && (
          <TabsContent value="attendance" className="mt-4">
            <Attendance batchId={batch.id} timeZone={batch.timeZone} />
          </TabsContent>
        )}
        {staff && (
          <TabsContent value="history" className="mt-4">
            <History batchId={batch.id} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}

function Overview({
  batch,
  onChange,
}: {
  batch: BatchSummary;
  onChange: (b: BatchSummary) => void;
}) {
  const admin = batch.viewerRole === "admin";
  const staff = batch.viewerRole !== "student";
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
      {staff ? (
        <BatchSettings batch={batch} onChange={onChange} />
      ) : (
        <SectionCard title="About this batch">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Fact label="Time zone" value={batch.timeZone} />
            <Fact label="Students" value={`${batch.activeStudents} of ${batch.capacity}`} />
            <Fact
              label="Next class"
              value={
                batch.nextSession
                  ? formatDateTime(batch.nextSession.startsAt, batch.timeZone)
                  : "None scheduled"
              }
            />
            <Fact
              label="Starts"
              value={
                batch.startsOn ? formatDate(`${batch.startsOn}T12:00:00Z`, batch.timeZone) : "—"
              }
            />
          </dl>
        </SectionCard>
      )}
      <div className="flex flex-col gap-6">
        <SectionCard title="Capacity">
          <div className="flex flex-col gap-2">
            <p className="text-sm tabular-nums">
              {batch.activeStudents} of {batch.capacity} places filled
            </p>
            <Progress
              value={(batch.activeStudents / batch.capacity) * 100}
              aria-label="Places filled"
            />
          </div>
        </SectionCard>
        <Instructors batch={batch} canEdit={admin} onChange={onChange} />
      </div>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium">{value}</dd>
    </div>
  );
}

function BatchSettings({
  batch,
  onChange,
}: {
  batch: BatchSummary;
  onChange: (b: BatchSummary) => void;
}) {
  const admin = batch.viewerRole === "admin";
  const initial = useMemo(
    () => ({
      name: batch.name,
      description: batch.description,
      capacity: String(batch.capacity),
      status: batch.status,
      defaultMode: batch.defaultMode,
      postingMode: batch.postingMode,
      timeZone: batch.timeZone,
    }),
    [batch],
  );
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<string, string>>>({});
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (key: keyof typeof form) => (value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function save() {
    const changes: UpdateBatchRequest = {};
    if (form.description !== batch.description) changes.description = form.description;
    if (form.postingMode !== batch.postingMode) changes.postingMode = form.postingMode;
    if (admin) {
      if (form.name !== batch.name) changes.name = form.name;
      if (Number(form.capacity) !== batch.capacity) changes.capacity = Number(form.capacity);
      if (form.status !== batch.status) changes.status = form.status;
      if (form.defaultMode !== batch.defaultMode) changes.defaultMode = form.defaultMode;
      if (form.timeZone !== batch.timeZone) changes.timeZone = form.timeZone;
    }
    if (Object.keys(changes).length === 0)
      return setMessage({ ok: true, text: "Nothing to save." });
    if (
      changes.status === "archived" &&
      !window.confirm(
        "Archive this batch? Future classes are cancelled and the group becomes read-only.",
      )
    )
      return;
    setBusy(true);
    setErrors({});
    setMessage(null);
    try {
      onChange(await api.batches.update(batch.id, changes));
      setMessage({ ok: true, text: "Saved." });
    } catch (e) {
      const failure = toFormFailure(e);
      setErrors(failure.fieldErrors);
      setMessage({ ok: false, text: failure.message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Settings"
      description={
        admin ? undefined : "Instructors can change the description and who may post in the group."
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <Field label="Name" error={errors.name} className="sm:col-span-2">
          <Input
            disabled={!admin}
            required
            minLength={2}
            maxLength={80}
            value={form.name}
            onChange={(e) => set("name")(e.target.value)}
          />
        </Field>
        <Field label="Description" error={errors.description} className="sm:col-span-2">
          <Textarea
            rows={3}
            maxLength={1000}
            value={form.description}
            onChange={(e) => set("description")(e.target.value)}
          />
        </Field>
        <Field label="Status" error={errors.status}>
          <select
            disabled={!admin}
            className={selectClass}
            value={form.status}
            onChange={(e) => set("status")(e.target.value)}
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </Field>
        <Field label="Capacity" error={errors.capacity}>
          <Input
            disabled={!admin}
            type="number"
            min={1}
            max={500}
            value={form.capacity}
            onChange={(e) => set("capacity")(e.target.value)}
          />
        </Field>
        <Field label="Classroom mode" error={errors.defaultMode}>
          <select
            disabled={!admin}
            className={selectClass}
            value={form.defaultMode}
            onChange={(e) => set("defaultMode")(e.target.value)}
          >
            <option value="regular">Regular</option>
            <option value="interactive">Interactive</option>
            <option value="premium">Premium</option>
          </select>
        </Field>
        <Field label="Time zone" error={errors.timeZone}>
          <Input
            disabled={!admin}
            value={form.timeZone}
            onChange={(e) => set("timeZone")(e.target.value)}
          />
        </Field>
        <Field
          label="Who can post in the group"
          error={errors.postingMode}
          className="sm:col-span-2"
        >
          <select
            className={selectClass}
            value={form.postingMode}
            onChange={(e) => set("postingMode")(e.target.value)}
          >
            <option value="everyone">Everyone in the batch</option>
            <option value="instructors">Only instructors (announcement mode)</option>
          </select>
        </Field>
        {message && (
          <p
            className={`text-sm sm:col-span-2 ${message.ok ? "text-muted-foreground" : "text-destructive"}`}
            role="status"
          >
            {message.text}
          </p>
        )}
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" disabled={busy}>
            Save changes
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function Instructors({
  batch,
  canEdit,
  onChange,
}: {
  batch: BatchSummary;
  canEdit: boolean;
  onChange: (b: BatchSummary) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [options, setOptions] = useState<AdminUser[]>([]);
  const [primary, setPrimary] = useState(batch.primaryInstructor?.id ?? "");
  const [assistants, setAssistants] = useState<string[]>(
    batch.assistantInstructors.map((a) => a.id),
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editing) return;
    api.admin
      .listUsers({ role: "instructor", status: "active", limit: 100 })
      .then((page) => setOptions(page.data))
      .catch((e) => setError(toFormFailure(e).message));
  }, [editing]);

  async function save() {
    setError(null);
    try {
      onChange(
        await api.batches.setInstructors(batch.id, {
          primaryInstructorId: primary,
          assistantInstructorIds: assistants,
        }),
      );
      setEditing(false);
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  return (
    <SectionCard
      title="Instructors"
      action={
        canEdit && !editing ? (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            Change
          </Button>
        ) : undefined
      }
    >
      {!editing ? (
        <ul className="flex flex-col gap-2 text-sm">
          <li>
            <span className="font-medium">{batch.primaryInstructor?.name ?? "Not assigned"}</span>
            <span className="text-muted-foreground"> · Lead</span>
          </li>
          {batch.assistantInstructors.map((a) => (
            <li key={a.id}>
              {a.name} <span className="text-muted-foreground">· Assistant</span>
            </li>
          ))}
        </ul>
      ) : (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Lead instructor">
            <select
              required
              className={selectClass}
              value={primary}
              onChange={(e) => {
                setPrimary(e.target.value);
                setAssistants((list) => list.filter((id) => id !== e.target.value));
              }}
            >
              <option value="" disabled>
                Choose…
              </option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </Field>
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1 font-medium">Assistants (up to 5)</legend>
            {options
              .filter((o) => o.id !== primary)
              .map((o) => (
                <label key={o.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={assistants.includes(o.id)}
                    onChange={(e) =>
                      setAssistants((list) =>
                        e.target.checked
                          ? [...list, o.id].slice(0, 5)
                          : list.filter((id) => id !== o.id),
                      )
                    }
                  />
                  {o.name}
                </label>
              ))}
          </fieldset>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={!primary}>
              Save
            </Button>
          </div>
        </form>
      )}
    </SectionCard>
  );
}

function Roster({
  batch,
  canEnroll,
  canRemove,
  onChange,
}: {
  batch: BatchSummary;
  canEnroll: boolean;
  canRemove: boolean;
  onChange: () => void;
}) {
  const [showPast, setShowPast] = useState(false);
  const [members, setMembers] = useState<BatchMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const staff = batch.viewerRole !== "student";

  const load = useCallback(
    () =>
      api.batches
        .members(batch.id, { status: showPast ? "all" : "active" })
        .then(setMembers)
        .catch((e) => setError(toFormFailure(e).message)),
    [batch.id, showPast],
  );
  useEffect(() => {
    void load();
  }, [load]);

  async function remove(member: BatchMember) {
    if (!window.confirm(`Remove ${member.name} from ${batch.name}? They lose access to the group.`))
      return;
    try {
      await api.batches.removeStudent(batch.id, member.userId);
      await load();
      onChange();
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  const students = (members ?? []).filter((m) => m.memberRole === "student");
  const full = batch.activeStudents >= batch.capacity;

  return (
    <div className="flex flex-col gap-6">
      {canEnroll && batch.status !== "archived" && (
        <EnrollStudent
          batch={batch}
          full={full}
          existing={new Set(students.filter((s) => s.status === "active").map((s) => s.userId))}
          onEnrolled={async () => {
            await load();
            onChange();
          }}
        />
      )}
      <SectionCard
        title={`${staff ? "Students" : "Members"} (${students.filter((s) => s.status === "active").length})`}
        action={
          staff ? (
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={showPast}
                onChange={(e) => setShowPast(e.target.checked)}
              />
              Show past students
            </label>
          ) : undefined
        }
        contentClassName="p-0"
      >
        {error && <p className="px-6 pb-2 text-sm text-destructive">{error}</p>}
        {!members ? (
          <Skeleton className="mx-6 mb-6 h-24" />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Name</TableHead>
                  {staff && <TableHead>Email</TableHead>}
                  {staff && <TableHead>Subscription</TableHead>}
                  <TableHead>Joined</TableHead>
                  {staff && <TableHead>Status</TableHead>}
                  {canRemove && <TableHead className="pr-6 text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {students.map((m) => (
                  <TableRow key={m.membershipId}>
                    <TableCell className="pl-6 font-medium">{m.name}</TableCell>
                    {staff && <TableCell className="text-muted-foreground">{m.email}</TableCell>}
                    {staff && (
                      <TableCell>
                        <StatusBadge status={m.subscriptionActive ? "active" : "inactive"} />
                      </TableCell>
                    )}
                    <TableCell className="whitespace-nowrap">
                      {m.joinedAt ? formatDate(m.joinedAt, batch.timeZone) : "—"}
                    </TableCell>
                    {staff && (
                      <TableCell>
                        <StatusBadge status={m.status} />
                      </TableCell>
                    )}
                    {canRemove && (
                      <TableCell className="pr-6 text-right">
                        {m.status === "active" && (
                          <Button variant="ghost" size="sm" onClick={() => remove(m)}>
                            <UserMinus aria-hidden="true" /> Remove
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
                {students.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="pl-6 text-muted-foreground">
                      No students yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function EnrollStudent({
  batch,
  full,
  existing,
  onEnrolled,
}: {
  batch: BatchSummary;
  full: boolean;
  existing: Set<string>;
  onEnrolled: () => Promise<void>;
}) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<AdminUser[]>([]);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const searching = q.trim().length >= 2;
  const visible = searching ? results : [];

  useEffect(() => {
    if (!searching) return;
    const timer = setTimeout(() => {
      api.admin
        .listUsers({ role: "student", status: "active", q: q.trim(), limit: 8 })
        .then((page) => setResults(page.data))
        .catch((e) => setMessage({ ok: false, text: toFormFailure(e).message }));
    }, 250);
    return () => clearTimeout(timer);
  }, [q, searching]);

  async function enroll(user: AdminUser) {
    setMessage(null);
    try {
      await api.batches.enroll(batch.id, user.id);
      setMessage({ ok: true, text: `${user.name} was enrolled and notified.` });
      setQ("");
      await onEnrolled();
    } catch (e) {
      setMessage({ ok: false, text: toFormFailure(e).message });
    }
  }

  return (
    <SectionCard
      title="Enroll a student"
      description={
        full
          ? "This batch is full. Raise the capacity to add more students."
          : "Search active student accounts by name or email."
      }
    >
      <div className="flex flex-col gap-3">
        <Input
          aria-label="Search students"
          placeholder="Name or email"
          disabled={full}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {visible.length > 0 && (
          <ul className="flex flex-col divide-y rounded-lg border">
            {visible.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{u.name}</span>
                  <span className="block truncate text-muted-foreground">{u.email}</span>
                </span>
                {existing.has(u.id) ? (
                  <span className="text-xs text-muted-foreground">Already enrolled</span>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => enroll(u)}>
                    <UserPlus aria-hidden="true" /> Enroll
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {message && (
          <p
            className={`text-sm ${message.ok ? "text-muted-foreground" : "text-destructive"}`}
            role="status"
          >
            {message.text}
          </p>
        )}
      </div>
    </SectionCard>
  );
}

function todayIn(timeZone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function Schedule({
  batch,
  canEdit,
  onChange,
}: {
  batch: BatchSummary;
  canEdit: boolean;
  onChange: () => void;
}) {
  const [sessions, setSessions] = useState<BatchSession[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const loadSessions = useCallback(() => {
    const from = new Date();
    const to = new Date(from.getTime() + 28 * 24 * 3600 * 1000);
    return api.batches
      .sessions(batch.id, { from: from.toISOString(), to: to.toISOString() })
      .then(setSessions)
      .catch((e) => setError(toFormFailure(e).message));
  }, [batch.id]);
  useEffect(() => {
    void loadSessions();
  }, [loadSessions, batch.schedules]);

  async function end(scheduleId: string) {
    const date = window.prompt(
      "Last day of this schedule (YYYY-MM-DD). Later classes are cancelled.",
      todayIn(batch.timeZone),
    );
    if (!date) return;
    try {
      await api.batches.endSchedule(batch.id, scheduleId, date);
      onChange();
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  const active = batch.schedules.filter(
    (s) => !s.validUntil || s.validUntil >= todayIn(batch.timeZone),
  );

  return (
    <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
      <SectionCard
        title="Weekly schedule"
        description={`Times in ${batch.timeZone}`}
        action={
          canEdit && !adding && batch.status !== "archived" ? (
            <Button size="sm" variant="outline" onClick={() => setAdding(true)}>
              Add
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-4">
          {adding && (
            <AddSchedule
              batch={batch}
              onCancel={() => setAdding(false)}
              onAdded={() => {
                setAdding(false);
                onChange();
              }}
            />
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          {active.length === 0 && !adding && (
            <p className="text-sm text-muted-foreground">No schedule yet.</p>
          )}
          <ul className="flex flex-col gap-3">
            {active.map((s) => (
              <li
                key={s.id}
                className="flex items-start justify-between gap-2 rounded-lg border p-3 text-sm"
              >
                <span>
                  <span className="block font-medium">
                    {formatWeekdays(s.weekdays)} · {formatClockTime(s.startTime)}
                  </span>
                  <span className="text-muted-foreground">
                    {formatDuration(s.durationMinutes)} · from {s.validFrom}
                    {s.validUntil && ` until ${s.validUntil}`}
                  </span>
                </span>
                {canEdit && (
                  <Button variant="ghost" size="xs" onClick={() => end(s.id)}>
                    End
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      </SectionCard>
      <SectionCard title="Next four weeks" contentClassName="p-0">
        {!sessions ? (
          <Skeleton className="mx-6 mb-6 h-24" />
        ) : sessions.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">No classes scheduled.</p>
        ) : (
          <ul className="flex flex-col divide-y">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 px-6 py-3 text-sm">
                <span>
                  <span className="block font-medium">
                    {formatDateTime(s.startsAt, batch.timeZone)}
                  </span>
                  <span className="text-muted-foreground">
                    {s.instructor?.name ?? "No instructor"}
                    {s.cancelledReason && ` · ${s.cancelledReason}`}
                  </span>
                </span>
                <StatusBadge status={s.status} />
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </div>
  );
}

function AddSchedule({
  batch,
  onCancel,
  onAdded,
}: {
  batch: BatchSummary;
  onCancel: () => void;
  onAdded: () => void;
}) {
  const [weekdays, setWeekdays] = useState<number[]>([1, 3, 5]);
  const [startTime, setStartTime] = useState("06:30");
  const [duration, setDuration] = useState("60");
  const [validFrom, setValidFrom] = useState(() => todayIn(batch.timeZone));
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setError(null);
    try {
      await api.batches.createSchedule(batch.id, {
        weekdays,
        startTime,
        durationMinutes: Number(duration),
        validFrom,
      });
      onAdded();
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  return (
    <form
      className="flex flex-col gap-3 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <fieldset className="flex flex-wrap gap-1.5">
        <legend className="mb-1.5 text-sm font-medium">Days</legend>
        {WEEKDAYS.map((label, day) => (
          <label
            key={label}
            className="flex items-center gap-1 rounded-md border px-2 py-1 text-xs has-checked:bg-primary has-checked:text-primary-foreground"
          >
            <input
              type="checkbox"
              className="sr-only"
              checked={weekdays.includes(day)}
              onChange={(e) =>
                setWeekdays((list) =>
                  e.target.checked ? [...list, day] : list.filter((d) => d !== day),
                )
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start time">
          <Input
            type="time"
            required
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
          />
        </Field>
        <Field label="Minutes">
          <Input
            type="number"
            min={15}
            max={240}
            required
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </Field>
      </div>
      <Field label="Starting from">
        <Input
          type="date"
          required
          value={validFrom}
          onChange={(e) => setValidFrom(e.target.value)}
        />
      </Field>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={weekdays.length === 0}>
          Add and schedule classes
        </Button>
      </div>
    </form>
  );
}

function Attendance({ batchId, timeZone }: { batchId: string; timeZone: string }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<BatchAttendance | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.batches
      .attendance(batchId, { days })
      .then(setData)
      .catch((e) => setError(toFormFailure(e).message));
  }, [batchId, days]);

  return (
    <div className="flex flex-col gap-6">
      <select
        aria-label="Period"
        className={`${selectClass} self-start`}
        value={days}
        onChange={(e) => setDays(Number(e.target.value))}
      >
        <option value={7}>Last 7 days</option>
        <option value={30}>Last 30 days</option>
        <option value={90}>Last 90 days</option>
      </select>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {!data ? (
        <Skeleton className="h-40" />
      ) : (
        <div className="grid gap-6 xl:grid-cols-2">
          <SectionCard title="By student" contentClassName="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">Student</TableHead>
                  <TableHead>Present</TableHead>
                  <TableHead>Absent</TableHead>
                  <TableHead className="pr-6">Rate</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.students.map((s) => (
                  <TableRow key={s.userId}>
                    <TableCell className="pl-6 font-medium">{s.name}</TableCell>
                    <TableCell className="tabular-nums">
                      {s.counts.present + s.counts.partial}
                    </TableCell>
                    <TableCell className="tabular-nums">{s.counts.absent}</TableCell>
                    <TableCell className="pr-6 tabular-nums">
                      {s.rate === null ? "—" : formatPercent(s.rate * 100)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </SectionCard>
          <SectionCard title="By class" contentClassName="p-0">
            {data.sessions.length === 0 ? (
              <p className="px-6 pb-6 text-sm text-muted-foreground">No classes in this period.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="pl-6">Class</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="pr-6">Attended</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="pl-6 whitespace-nowrap">
                        {formatDateTime(s.startsAt, timeZone)}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={s.status} />
                      </TableCell>
                      <TableCell className="pr-6 tabular-nums">
                        {s.counts.present + s.counts.partial}/{s.recorded}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </SectionCard>
        </div>
      )}
    </div>
  );
}

function describe(entry: BatchHistoryEntry): string {
  const label = humanize(entry.action.replace(/^(batch|group)\./, ""));
  const after = (entry.after ?? {}) as Record<string, unknown>;
  const before = (entry.before ?? {}) as Record<string, unknown>;
  const detail =
    after.name ?? before.name ?? after.title ?? after.reason ?? after.status ?? after.validUntil;
  return typeof detail === "string" ? `${label}: ${detail}` : label;
}

function History({ batchId }: { batchId: string }) {
  const [entries, setEntries] = useState<BatchHistoryEntry[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timeZone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone, []);

  const load = useCallback(
    (more?: string) =>
      api.batches
        .history(batchId, { cursor: more })
        .then((page) => {
          setEntries((current) => (more ? [...(current ?? []), ...page.data] : page.data));
          setCursor(page.page.nextCursor);
        })
        .catch((e) => setError(toFormFailure(e).message)),
    [batchId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card className="p-0">
      {error && <p className="p-6 text-sm text-destructive">{error}</p>}
      {!entries ? (
        <Skeleton className="m-6 h-24" />
      ) : (
        <ol className="flex flex-col divide-y">
          {entries.map((e) => (
            <li
              key={e.id}
              className="flex flex-wrap items-baseline justify-between gap-2 px-6 py-3 text-sm"
            >
              <span>
                <span className="font-medium">{describe(e)}</span>
                <span className="text-muted-foreground"> · {e.actor?.name ?? "System"}</span>
              </span>
              <time dateTime={e.createdAt} className="text-xs text-muted-foreground">
                {formatDateTime(e.createdAt, timeZone)}
              </time>
            </li>
          ))}
          {entries.length === 0 && (
            <li className="px-6 py-4 text-sm text-muted-foreground">No history yet.</li>
          )}
        </ol>
      )}
      {cursor && (
        <div className="flex justify-center p-4">
          <Button variant="outline" size="sm" onClick={() => void load(cursor)}>
            Load more
          </Button>
        </div>
      )}
    </Card>
  );
}
