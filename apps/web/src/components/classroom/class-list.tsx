"use client";

import { CalendarX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import {
  ATTENDANCE_STATUSES,
  type AttendanceStatus,
  type ClassAttendance,
  type ClassListItem,
} from "@repo/contracts";
import { EmptyState } from "@/components/common/empty-state";
import { ModeBadge } from "@/components/common/mode-badge";
import { StatusBadge } from "@/components/common/status-badge";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatDate, formatTimeRange, humanize } from "@/lib/format";
import { cn } from "@/lib/utils";

const DAY = 86_400_000;
const JOIN_WINDOW_MS = 15 * 60_000;

/**
 * Classes across the viewer's batches, from GET /classes. Links into the classroom, where the
 * server decides whether the viewer may join. Hosts can open attendance for ended classes.
 */
export function ClassList({
  view,
  roomHref,
}: {
  view: "upcoming" | "past";
  /** Classroom path for a class id, e.g. `/student/classes/{id}/live`. */
  roomHref: string;
}) {
  const [classes, setClasses] = useState<ClassListItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    const from = view === "past" ? new Date(now - 28 * DAY) : new Date(now - DAY);
    const to = view === "past" ? new Date(now) : new Date(now + 14 * DAY);
    api.classes
      .list({ from: from.toISOString(), to: to.toISOString() })
      .then((list) =>
        setClasses(
          view === "past"
            ? list.filter((c) => new Date(c.endsAt).getTime() <= now).reverse()
            : list.filter((c) => new Date(c.endsAt).getTime() > now),
        ),
      )
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, [view, now]);

  if (error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  if (!classes) return <Skeleton className="h-48" />;
  if (classes.length === 0) {
    return (
      <EmptyState
        icon={CalendarX}
        title={view === "past" ? "No past classes" : "No upcoming classes"}
        description="Classes from your batches appear here."
      />
    );
  }

  const days = new Map<string, ClassListItem[]>();
  for (const c of classes) {
    const key = formatDate(c.startsAt, c.batch.timeZone);
    days.set(key, [...(days.get(key) ?? []), c]);
  }

  return (
    <div className="flex flex-col gap-6">
      {[...days].map(([day, items]) => (
        <section key={day} aria-label={day} className="flex flex-col gap-2">
          <h2 className="text-sm font-medium text-muted-foreground">{day}</h2>
          <ul className="flex flex-col divide-y rounded-xl border bg-card">
            {items.map((c) => (
              <ClassRow key={c.id} item={c} now={now} href={roomHref.replace("{id}", c.id)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function ClassRow({ item, now, href }: { item: ClassListItem; now: number; href: string }) {
  const [showAttendance, setShowAttendance] = useState(false);
  const starts = new Date(item.startsAt).getTime();
  const ends = new Date(item.endsAt).getTime();
  const open =
    item.status === "live" ||
    (item.status === "scheduled" && now >= starts - JOIN_WINDOW_MS && now < ends);
  const host = item.role === "host";
  return (
    <li className="flex flex-col gap-3 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{item.title}</p>
          <p className="text-sm text-muted-foreground">
            {formatTimeRange(item.startsAt, item.endsAt, item.batch.timeZone)} · {item.batch.name}
            {item.instructor && ` · ${item.instructor.name}`}
          </p>
        </div>
        <ModeBadge mode={item.mode} />
        <StatusBadge status={item.status} />
        {item.status !== "cancelled" && item.status !== "completed" && (
          <Button asChild size="sm" variant={open ? "default" : "outline"}>
            <Link href={href}>
              {item.status === "live"
                ? host
                  ? "Enter"
                  : "Join now"
                : open && host
                  ? "Start"
                  : "Open lobby"}
            </Link>
          </Button>
        )}
        {host && item.status === "completed" && (
          <Button
            size="sm"
            variant="outline"
            aria-expanded={showAttendance}
            onClick={() => setShowAttendance((v) => !v)}
          >
            Attendance
          </Button>
        )}
      </div>
      {showAttendance && <AttendancePanel classId={item.id} />}
    </li>
  );
}

const minutes = (seconds: number) => `${Math.round(seconds / 60)} min`;

/** Recorded attendance for one class, with corrections (audited on the server). */
function AttendancePanel({ classId }: { classId: string }) {
  const [data, setData] = useState<ClassAttendance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    api.classes
      .attendance(classId)
      .then(setData)
      .catch((e: unknown) => setError(toFormFailure(e).message));
  }, [classId]);

  if (error)
    return (
      <p role="alert" className="text-sm text-destructive">
        {error}
      </p>
    );
  if (!data) return <Skeleton className="h-24" />;
  return (
    <div className="rounded-lg border">
      <p className="border-b px-3 py-2 text-xs text-muted-foreground">
        Present means connected for at least {data.thresholdPercent}% of the{" "}
        {minutes(data.scheduledSeconds)} class.
      </p>
      <table className="w-full text-sm">
        <thead className="text-left text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-normal">
              Student
            </th>
            <th scope="col" className="px-3 py-2 font-normal">
              Status
            </th>
            <th scope="col" className="px-3 py-2 font-normal">
              Connected
            </th>
            <th scope="col" className="px-3 py-2">
              <span className="sr-only">Actions</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {data.entries.map((entry) => (
            <tr key={entry.student.id} className="align-top">
              <td className="px-3 py-2">{entry.student.name}</td>
              <td className="px-3 py-2">
                {entry.status ? humanize(entry.status) : "—"}
                {entry.corrected && (
                  <span className="block text-xs text-muted-foreground">
                    Corrected: {entry.correctionReason}
                  </span>
                )}
              </td>
              <td className="px-3 py-2 tabular-nums">{minutes(entry.connectedSeconds)}</td>
              <td className="px-3 py-2 text-right">
                {editing === entry.student.id ? (
                  <CorrectionForm
                    classId={classId}
                    studentId={entry.student.id}
                    current={entry.status}
                    onDone={(updated) => {
                      setEditing(null);
                      if (updated) {
                        setData({
                          ...data,
                          entries: data.entries.map((e) =>
                            e.student.id === updated.student.id ? updated : e,
                          ),
                        });
                      }
                    }}
                  />
                ) : (
                  <Button size="xs" variant="ghost" onClick={() => setEditing(entry.student.id)}>
                    Correct
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CorrectionForm({
  classId,
  studentId,
  current,
  onDone,
}: {
  classId: string;
  studentId: string;
  current: AttendanceStatus | null;
  onDone: (updated: ClassAttendance["entries"][number] | null) => void;
}) {
  const [status, setStatus] = useState<AttendanceStatus>(current ?? "present");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-col items-end gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          onDone(await api.classes.correctAttendance(classId, studentId, { status, reason }));
        } catch (err) {
          const failure = toFormFailure(err);
          setError(failure.fieldErrors.reason ?? failure.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <label className="sr-only" htmlFor={`status-${studentId}`}>
        Status
      </label>
      <select
        id={`status-${studentId}`}
        value={status}
        onChange={(e) => setStatus(e.target.value as AttendanceStatus)}
        className="rounded-md border bg-background px-2 py-1"
      >
        {ATTENDANCE_STATUSES.map((s) => (
          <option key={s} value={s}>
            {humanize(s)}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor={`reason-${studentId}`}>
        Reason
      </label>
      <input
        id={`reason-${studentId}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        placeholder="Reason (required)"
        maxLength={500}
        className={cn(
          "w-48 rounded-md border bg-background px-2 py-1",
          error && "border-destructive",
        )}
      />
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
      <span className="flex gap-1">
        <Button type="button" size="xs" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <Button type="submit" size="xs" disabled={busy || reason.trim().length < 3}>
          Save
        </Button>
      </span>
    </form>
  );
}
