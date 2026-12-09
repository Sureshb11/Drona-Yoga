"use client";

import {
  USER_ROLES,
  USER_STATUSES,
  type AdminUser,
  type UserRole,
  type UserStatus,
} from "@repo/contracts";
import { Search, UserRound } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { selectClass } from "@/components/batches/batch-directory";
import { EmptyState } from "@/components/common/empty-state";
import { StatusBadge } from "@/components/common/status-badge";
import { InviteInstructorButton } from "@/components/admin/invite-instructor";
import { toFormFailure } from "@/components/forms/api-error";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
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
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { formatDate, humanize } from "@/lib/format";

const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: "Admin",
  instructor: "Instructor",
  student: "Student",
};

/**
 * Role and status change, with a required reason. The server checks the permission, refuses
 * self-demotion and removing the last admin, signs a suspended user out and audit-logs the change.
 */
function AccessForm({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  onClose: () => void;
  onSaved: (user: AdminUser) => void;
}) {
  const [role, setRole] = useState<UserRole>(user.role);
  const [status, setStatus] = useState<"active" | "suspended">(
    user.status === "suspended" ? "suspended" : "active",
  );
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const changes = {
      ...(role !== user.role ? { role } : {}),
      ...(status !== user.status ? { status } : {}),
    };
    if (Object.keys(changes).length === 0) {
      setError("Nothing to change.");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Give a reason (at least 3 characters). It is kept in the audit log.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      onSaved(await api.admin.updateUser(user.id, { ...changes, reason: reason.trim() }));
    } catch (e) {
      setError(toFormFailure(e).message);
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-5 px-4 pb-6">
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Role
        <select
          className={selectClass}
          value={role}
          onChange={(e) => setRole(e.target.value as UserRole)}
        >
          {USER_ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </select>
        <span className="text-xs font-normal text-muted-foreground">
          One role per account. Admins manage everything; instructors teach the batches they are
          assigned to.
        </span>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Status
        <select
          className={selectClass}
          value={status}
          onChange={(e) => setStatus(e.target.value as "active" | "suspended")}
        >
          <option value="active">Active</option>
          <option value="suspended">Suspended (signed out everywhere)</option>
        </select>
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Reason
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          required
          placeholder="For example: joined as a teacher for the evening batches"
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}

function AccessSheet({
  user,
  onClose,
  onSaved,
}: {
  user: AdminUser | null;
  onClose: () => void;
  onSaved: (user: AdminUser) => void;
}) {
  return (
    <Sheet open={user !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{user?.name ?? "User"}</SheetTitle>
          <SheetDescription>{user?.email}</SheetDescription>
        </SheetHeader>
        {user && <AccessForm key={user.id} user={user} onClose={onClose} onSaved={onSaved} />}
      </SheetContent>
    </Sheet>
  );
}

/** Emails a pending invitee a fresh link; the previous link stops working. */
function ResendInviteButton({ user }: { user: AdminUser }) {
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  async function resend() {
    setState("sending");
    setError(null);
    try {
      await api.admin.resendInvite(user.id);
      setState("sent");
    } catch (e) {
      setError(toFormFailure(e).message);
      setState("idle");
    }
  }
  return (
    <span className="inline-flex flex-col items-end">
      <Button
        variant="ghost"
        size="sm"
        disabled={state !== "idle"}
        onClick={() => void resend()}
        aria-label={`Resend invite to ${user.email}`}
      >
        {state === "sending" ? "Sending…" : state === "sent" ? "Invite sent" : "Resend invite"}
      </Button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </span>
  );
}

/** /admin/users: every account, with search, filters, paging and role/status changes. */
export function UsersAdmin() {
  const [rows, setRows] = useState<AdminUser[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<UserRole | "">("");
  const [status, setStatus] = useState<UserStatus | "">("");
  const [editing, setEditing] = useState<AdminUser | null>(null);

  const fetchPage = useCallback(
    (more?: string) =>
      api.admin.listUsers({
        q: query || undefined,
        role: role || undefined,
        status: status || undefined,
        limit: 25,
        cursor: more,
      }),
    [query, role, status],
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
  }, [fetchPage]);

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
                placeholder="Name or email"
                className="w-64"
              />
              <Button type="submit" variant="outline" size="icon" aria-label="Search">
                <Search aria-hidden="true" />
              </Button>
            </span>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Role
            <select
              className={selectClass}
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole | "")}
            >
              <option value="">All roles</option>
              {USER_ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Status
            <select
              className={selectClass}
              value={status}
              onChange={(e) => setStatus(e.target.value as UserStatus | "")}
            >
              <option value="">All statuses</option>
              {USER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {humanize(s)}
                </option>
              ))}
            </select>
          </label>
        </form>
        <InviteInstructorButton
          variant="outline"
          onInvited={(user) =>
            setRows((current) => [user, ...(current ?? []).filter((u) => u.id !== user.id)])
          }
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!rows && !error && <Skeleton className="h-64 w-full" />}
      {rows?.length === 0 && (
        <EmptyState
          icon={UserRound}
          title="No users found"
          description="Try another search or filter."
        />
      )}
      {rows && rows.length > 0 && (
        <Card className="p-0">
          <div className="overflow-x-auto">
            <Table>
              <caption className="sr-only">Users, newest first</caption>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-6">User</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Joined</TableHead>
                  <TableHead>Last sign-in</TableHead>
                  <TableHead className="pr-6">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell className="pl-6">
                      <p className="font-medium">{u.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {u.email}
                        {!u.emailVerified && " · email not confirmed"}
                      </p>
                    </TableCell>
                    <TableCell>{ROLE_LABEL[u.role]}</TableCell>
                    <TableCell>
                      {u.invitePending && u.status === "active" ? (
                        <StatusBadge status="invited" />
                      ) : (
                        <StatusBadge status={u.status} />
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{formatDate(u.createdAt)}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {u.lastActiveAt ? formatDate(u.lastActiveAt) : "Never"}
                    </TableCell>
                    <TableCell className="pr-6 text-right">
                      <span className="inline-flex items-start gap-1">
                        {u.invitePending && u.status === "active" && (
                          <ResendInviteButton user={u} />
                        )}
                        <Button variant="ghost" size="sm" onClick={() => setEditing(u)}>
                          Change access
                        </Button>
                      </span>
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
      <AccessSheet
        user={editing}
        onClose={() => setEditing(null)}
        onSaved={(saved) => {
          setRows((current) => current?.map((u) => (u.id === saved.id ? saved : u)) ?? null);
          setEditing(null);
        }}
      />
    </div>
  );
}
