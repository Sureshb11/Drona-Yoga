"use client";

import { ATTACHMENT_LIMITS, type BatchMember, type GroupMessage } from "@repo/contracts";
import {
  ArrowLeft,
  FileText,
  Lock,
  Megaphone,
  MessagesSquare,
  Paperclip,
  Pin,
  PinOff,
  Reply,
  Send,
  Trash2,
  VolumeX,
  WifiOff,
  X,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { SectionCard } from "@/components/common/section-card";
import { UserAvatar } from "@/components/common/user-avatar";
import { toFormFailure } from "@/components/forms/api-error";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { dayKey, formatBytes, formatDateTime, formatRelativeDay, formatTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useGroupFeed } from "./use-group-feed";

const ACCEPT = [...ATTACHMENT_LIMITS.imageTypes, ...ATTACHMENT_LIMITS.documentTypes].join(",");
const ROLE_LABEL = { admin: "Admin", instructor: "Instructor", student: null } as const;

function viewerTimeZone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

interface PendingFile {
  key: string;
  file: File;
}

/**
 * A batch group: persistent history, live updates (long polling), text, photos and documents,
 * replies, announcements, members and moderation. Every permission is decided by the server;
 * the flags in `detail.viewer` only choose which controls to show.
 */
export function GroupChat({ batchId, backHref }: { batchId: string; backHref: string }) {
  const feed = useGroupFeed(batchId);
  const { detail, state } = feed;

  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-[28rem] w-full" />
      </div>
    );
  }
  if (state.status !== "ready") {
    return (
      <div className="flex flex-col gap-6">
        <BackLink href={backHref} />
        <Card className="p-8">
          <EmptyState
            icon={state.status === "locked" ? Lock : MessagesSquare}
            title={
              state.status === "locked"
                ? "A subscription is needed for this group"
                : state.status === "missing"
                  ? "Group not available"
                  : "Something went wrong"
            }
            description={state.message}
            action={
              state.status === "locked" ? (
                <Button asChild>
                  <Link href="/student/plans">See plans</Link>
                </Button>
              ) : undefined
            }
          />
        </Card>
      </div>
    );
  }

  if (!detail) return null;

  return (
    <div className="flex flex-col gap-6">
      <BackLink href={backHref} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-2xl font-medium sm:text-3xl">{detail.group.name}</h1>
          <p className="text-sm text-muted-foreground">
            {detail.group.memberCount} members
            {detail.group.postingMode === "instructors" && " · Only instructors can post"}
            {detail.group.batchStatus === "archived" && " · Archived (read-only)"}
          </p>
        </div>
        {!feed.connected && (
          <p
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
            role="status"
          >
            <WifiOff aria-hidden="true" className="size-4" /> Reconnecting…
          </p>
        )}
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Thread batchId={batchId} feed={feed} />
        <div className="flex flex-col gap-6">
          <Announcements batchId={batchId} feed={feed} />
          <Members
            batchId={batchId}
            canModerate={detail.viewer.canModerate}
            isAdmin={detail.viewer.role === "admin"}
          />
        </div>
      </div>
    </div>
  );
}

function BackLink({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      All groups
    </Link>
  );
}

type Feed = ReturnType<typeof useGroupFeed>;

function Thread({ batchId, feed }: { batchId: string; feed: Feed }) {
  const detail = feed.detail!;
  const timeZone = useMemo(() => viewerTimeZone(), []);
  const [now, setNow] = useState(() => new Date());
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const lastId = feed.messages.at(-1)?.id;

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);

  // Stay pinned to the newest message unless the reader scrolled up to read history.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && nearBottom.current) el.scrollTop = el.scrollHeight;
  }, [lastId]);

  const days = useMemo(() => {
    const groups: Array<{ key: string; label: string; items: GroupMessage[] }> = [];
    for (const message of feed.messages) {
      const key = dayKey(message.createdAt, timeZone);
      const last = groups.at(-1);
      if (last?.key === key) last.items.push(message);
      else
        groups.push({
          key,
          label: formatRelativeDay(message.createdAt, now, timeZone),
          items: [message],
        });
    }
    return groups;
  }, [feed.messages, now, timeZone]);

  async function remove(message: GroupMessage) {
    const own = message.mine;
    if (!window.confirm(own ? "Delete this message for everyone?" : "Remove this message?")) return;
    try {
      feed.applyMessages([await api.groups.remove(batchId, message.id)]);
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  return (
    <Card className="flex h-[36rem] flex-col gap-0 overflow-hidden p-0 lg:h-[calc(100vh-14rem)]">
      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          nearBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
        }}
        className="flex-1 overflow-y-auto"
      >
        <div className="flex flex-col gap-6 p-4 sm:p-6">
          {feed.hasOlder && (
            <Button
              variant="outline"
              size="sm"
              className="self-center"
              onClick={() => feed.loadOlder().catch((e) => setError(toFormFailure(e).message))}
            >
              Load earlier messages
            </Button>
          )}
          {feed.messages.length === 0 && (
            <EmptyState
              icon={MessagesSquare}
              title="No messages yet"
              description="Say hello to your batch."
            />
          )}
          <ol aria-label="Messages" aria-live="polite" className="flex flex-col gap-6">
            {days.map((day) => (
              <li key={day.key} className="flex flex-col gap-4">
                <p className="mx-auto rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground">
                  {day.label}
                </p>
                <ol className="flex flex-col gap-4">
                  {day.items.map((m) => (
                    <MessageItem
                      key={m.id}
                      message={m}
                      timeZone={timeZone}
                      canPost={detail.viewer.canPost}
                      canDelete={!m.deleted && (m.mine || detail.viewer.canModerate)}
                      onReply={() => setReplyTo(m)}
                      onDelete={() => remove(m)}
                    />
                  ))}
                </ol>
              </li>
            ))}
          </ol>
        </div>
      </div>
      {error && (
        <Alert variant="destructive" className="rounded-none border-x-0 border-b-0">
          <AlertDescription className="flex items-center justify-between gap-2">
            {error}
            <Button variant="ghost" size="icon-xs" onClick={() => setError(null)}>
              <X aria-hidden="true" />
              <span className="sr-only">Dismiss</span>
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <Composer
        batchId={batchId}
        canPost={detail.viewer.canPost}
        blockedReason={detail.viewer.postingBlockedReason}
        mutedUntil={detail.viewer.mutedUntil}
        timeZone={timeZone}
        replyTo={replyTo}
        onCancelReply={() => setReplyTo(null)}
        onSent={(message) => {
          nearBottom.current = true;
          setReplyTo(null);
          feed.applyMessages([message]);
        }}
        onBlocked={() => feed.refreshDetail().catch(() => {})}
      />
    </Card>
  );
}

function MessageItem({
  message: m,
  timeZone,
  canPost,
  canDelete,
  onReply,
  onDelete,
}: {
  message: GroupMessage;
  timeZone: string;
  canPost: boolean;
  canDelete: boolean;
  onReply: () => void;
  onDelete: () => void;
}) {
  const badge = ROLE_LABEL[m.author.role];
  return (
    <li className={cn("group flex gap-3", m.mine && "flex-row-reverse")}>
      <UserAvatar name={m.author.name} src={null} className="size-8" />
      <div className={cn("flex max-w-[80%] flex-col gap-1", m.mine && "items-end")}>
        <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="font-medium text-foreground">{m.mine ? "You" : m.author.name}</span>
          {badge && (
            <span className="rounded-full bg-primary/10 px-1.5 py-px text-[0.65rem] font-semibold text-primary-strong">
              {badge}
            </span>
          )}
          <time dateTime={m.createdAt} title={formatDateTime(m.createdAt, timeZone)}>
            {formatTime(m.createdAt, timeZone)}
          </time>
        </p>
        {m.deleted ? (
          <p className="rounded-2xl border border-dashed px-4 py-2 text-sm text-muted-foreground italic">
            {m.deletedByModerator ? "Removed by a moderator" : "This message was deleted"}
          </p>
        ) : (
          <div
            className={cn(
              "flex flex-col gap-2 rounded-2xl px-4 py-2.5 text-sm leading-relaxed",
              m.mine
                ? "rounded-tr-sm bg-primary text-primary-foreground"
                : "rounded-tl-sm bg-muted",
            )}
          >
            {m.replyTo && (
              <div
                className={cn(
                  "rounded-md border-l-2 px-2 py-1 text-xs",
                  m.mine
                    ? "border-primary-foreground/60 bg-black/10"
                    : "border-primary bg-background/60",
                )}
              >
                <p className="font-medium">{m.replyTo.authorName}</p>
                <p className="line-clamp-2 opacity-80">{m.replyTo.preview ?? "Deleted message"}</p>
              </div>
            )}
            {m.attachments.length > 0 && <Attachments message={m} />}
            {m.body && <p className="break-words whitespace-pre-wrap">{m.body}</p>}
          </div>
        )}
        {!m.deleted && (canPost || canDelete) && (
          <div className="flex gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            {canPost && (
              <Button variant="ghost" size="xs" onClick={onReply}>
                <Reply aria-hidden="true" /> Reply
              </Button>
            )}
            {canDelete && (
              <Button variant="ghost" size="xs" onClick={onDelete}>
                <Trash2 aria-hidden="true" /> {m.mine ? "Delete" : "Remove"}
              </Button>
            )}
          </div>
        )}
      </div>
    </li>
  );
}

function Attachments({ message }: { message: GroupMessage }) {
  const images = message.attachments.filter((a) => a.kind === "image");
  const documents = message.attachments.filter((a) => a.kind === "document");
  return (
    <div className="flex flex-col gap-2">
      {images.length > 0 && (
        <div className={cn("grid gap-1.5", images.length > 1 && "grid-cols-2")}>
          {images.map((a) => (
            <a key={a.id} href={a.url} target="_blank" rel="noreferrer" className="block">
              {/* Private, authorised images: served by our API with the session cookie. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={a.url}
                alt={a.fileName}
                loading="lazy"
                className="max-h-64 w-full rounded-lg bg-background/40 object-cover"
              />
            </a>
          ))}
        </div>
      )}
      {documents.map((a) => (
        <a
          key={a.id}
          href={a.url}
          download={a.fileName}
          className="flex items-center gap-2 rounded-lg bg-background/70 px-3 py-2 text-foreground hover:bg-background"
        >
          <FileText aria-hidden="true" className="size-5 shrink-0 text-primary-strong" />
          <span className="min-w-0">
            <span className="block truncate font-medium">{a.fileName}</span>
            <span className="text-xs text-muted-foreground">{formatBytes(a.sizeBytes)}</span>
          </span>
        </a>
      ))}
    </div>
  );
}

function Composer({
  batchId,
  canPost,
  blockedReason,
  mutedUntil,
  timeZone,
  replyTo,
  onCancelReply,
  onSent,
  onBlocked,
}: {
  batchId: string;
  canPost: boolean;
  blockedReason: string | null;
  mutedUntil: string | null;
  timeZone: string;
  replyTo: GroupMessage | null;
  onCancelReply: () => void;
  onSent: (message: GroupMessage) => void;
  onBlocked: () => void;
}) {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (replyTo) textarea.current?.focus();
  }, [replyTo]);

  const addFiles = useCallback((list: FileList | null) => {
    setError(null);
    const chosen = [...(list ?? [])];
    const tooBig = chosen.find((f) => f.size > ATTACHMENT_LIMITS.maxBytes);
    if (tooBig)
      setError(`${tooBig.name} is larger than ${formatBytes(ATTACHMENT_LIMITS.maxBytes)}.`);
    setFiles((current) =>
      [
        ...current,
        ...chosen
          .filter((f) => f.size <= ATTACHMENT_LIMITS.maxBytes)
          .map((file) => ({ key: crypto.randomUUID(), file })),
      ].slice(0, ATTACHMENT_LIMITS.maxPerMessage),
    );
    if (fileInput.current) fileInput.current.value = "";
  }, []);

  if (!canPost) {
    return (
      <p className="border-t bg-muted/40 p-4 text-center text-sm text-muted-foreground">
        {blockedReason ?? "You can read this group but not post in it."}
        {mutedUntil && new Date(mutedUntil) > new Date() ? (
          <span className="block">Muted until {formatDateTime(mutedUntil, timeZone)}.</span>
        ) : null}
      </p>
    );
  }

  async function send() {
    if (sending || (!body.trim() && files.length === 0)) return;
    setSending(true);
    setError(null);
    try {
      const attachmentIds: string[] = [];
      for (const pending of files) {
        const form = new FormData();
        form.append("file", pending.file, pending.file.name);
        attachmentIds.push((await api.groups.upload(batchId, form)).id);
      }
      const message = await api.groups.post(batchId, {
        body: body.trim(),
        replyToId: replyTo?.id,
        attachmentIds,
      });
      setBody("");
      setFiles([]);
      onSent(message);
    } catch (e) {
      const failure = toFormFailure(e);
      setError(failure.message);
      if (failure.code === "FORBIDDEN") onBlocked();
    } finally {
      setSending(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-2 border-t p-3 sm:p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {replyTo && (
        <div className="flex items-center justify-between gap-2 rounded-md border-l-2 border-primary bg-muted px-3 py-1.5 text-xs">
          <span className="min-w-0">
            <span className="font-medium">
              Replying to {replyTo.mine ? "yourself" : replyTo.author.name}
            </span>
            <span className="block truncate text-muted-foreground">
              {replyTo.body || (replyTo.attachments.length ? "Attachment" : "")}
            </span>
          </span>
          <Button type="button" variant="ghost" size="icon-xs" onClick={onCancelReply}>
            <X aria-hidden="true" />
            <span className="sr-only">Cancel reply</span>
          </Button>
        </div>
      )}
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Files to send">
          {files.map((f) => (
            <li
              key={f.key}
              className="flex items-center gap-1.5 rounded-full border bg-muted px-2.5 py-1 text-xs"
            >
              <span className="max-w-40 truncate">{f.file.name}</span>
              <span className="text-muted-foreground">{formatBytes(f.file.size)}</span>
              <button
                type="button"
                onClick={() => setFiles((current) => current.filter((c) => c.key !== f.key))}
                className="rounded-full p-0.5 hover:bg-background"
              >
                <X aria-hidden="true" className="size-3" />
                <span className="sr-only">Remove {f.file.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <div className="flex items-end gap-2">
        <input
          ref={fileInput}
          type="file"
          multiple
          accept={ACCEPT}
          className="sr-only"
          id={`attach-${batchId}`}
          onChange={(e) => addFiles(e.target.files)}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={files.length >= ATTACHMENT_LIMITS.maxPerMessage}
          onClick={() => fileInput.current?.click()}
        >
          <Paperclip aria-hidden="true" />
          <span className="sr-only">Attach photos or documents</span>
        </Button>
        <label htmlFor={`composer-${batchId}`} className="sr-only">
          Message
        </label>
        <Textarea
          ref={textarea}
          id={`composer-${batchId}`}
          rows={1}
          maxLength={4000}
          value={body}
          placeholder="Write a message"
          className="max-h-40 min-h-10 flex-1 resize-none"
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <Button
          type="submit"
          size="icon"
          disabled={sending || (!body.trim() && files.length === 0)}
        >
          <Send aria-hidden="true" />
          <span className="sr-only">{sending ? "Sending" : "Send message"}</span>
        </Button>
      </div>
    </form>
  );
}

function Announcements({ batchId, feed }: { batchId: string; feed: Feed }) {
  const viewer = feed.detail!.viewer;
  const timeZone = useMemo(() => viewerTimeZone(), []);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const visible = viewer.canAnnounce
    ? feed.announcements
    : feed.announcements.filter((a) => a.pinned);

  async function publish() {
    setBusy(true);
    setError(null);
    try {
      feed.applyAnnouncement(await api.groups.announce(batchId, { title, body, pinned: true }));
      setTitle("");
      setBody("");
      setOpen(false);
    } catch (e) {
      setError(toFormFailure(e).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SectionCard
      title="Announcements"
      action={
        viewer.canAnnounce && !open ? (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
            <Megaphone aria-hidden="true" /> New
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4">
        {open && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void publish();
            }}
          >
            <Input
              aria-label="Announcement title"
              placeholder="Title"
              value={title}
              maxLength={120}
              required
              onChange={(e) => setTitle(e.target.value)}
            />
            <Textarea
              aria-label="Announcement"
              placeholder="What should everyone know?"
              value={body}
              maxLength={4000}
              required
              rows={3}
              onChange={(e) => setBody(e.target.value)}
            />
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={busy}>
                Publish and notify
              </Button>
            </div>
          </form>
        )}
        {visible.length === 0 && !open && (
          <p className="text-sm text-muted-foreground">No announcements yet.</p>
        )}
        <ul className="flex flex-col gap-3">
          {visible.slice(0, 5).map((a) => (
            <li key={a.id} className="flex flex-col gap-1 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="flex items-center gap-1.5 text-sm font-medium">
                  {a.pinned && <Pin aria-label="Pinned" className="size-3.5 text-primary-strong" />}
                  {a.title}
                </p>
                {viewer.canAnnounce && (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={async () => {
                      try {
                        feed.applyAnnouncement(
                          await api.groups.updateAnnouncement(batchId, a.id, { pinned: !a.pinned }),
                        );
                      } catch (e) {
                        setError(toFormFailure(e).message);
                      }
                    }}
                  >
                    {a.pinned ? <PinOff aria-hidden="true" /> : <Pin aria-hidden="true" />}
                    <span className="sr-only">{a.pinned ? "Unpin" : "Pin"}</span>
                  </Button>
                )}
              </div>
              <p className="text-sm whitespace-pre-wrap text-muted-foreground">{a.body}</p>
              <p className="text-xs text-muted-foreground">
                {a.author.name} · {formatDateTime(a.publishedAt, timeZone)}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </SectionCard>
  );
}

const MUTE_OPTIONS = [
  { label: "1 hour", minutes: 60 },
  { label: "1 day", minutes: 24 * 60 },
  { label: "1 week", minutes: 7 * 24 * 60 },
];

function Members({
  batchId,
  canModerate,
  isAdmin,
}: {
  batchId: string;
  canModerate: boolean;
  isAdmin: boolean;
}) {
  const [members, setMembers] = useState<BatchMember[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [muting, setMuting] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState(60);

  const load = useCallback(
    () =>
      api.batches
        .members(batchId)
        .then(setMembers)
        .catch((e) => setError(toFormFailure(e).message)),
    [batchId],
  );
  useEffect(() => {
    void load();
  }, [load]);

  const order = { primary_instructor: 0, assistant_instructor: 1, student: 2 } as const;
  const sorted = [...(members ?? [])].sort(
    (a, b) => order[a.memberRole] - order[b.memberRole] || a.name.localeCompare(b.name),
  );
  const isMuted = (m: BatchMember) => !!m.mutedUntil && new Date(m.mutedUntil) > new Date();

  async function toggleMute(member: BatchMember, mute: boolean) {
    setError(null);
    try {
      if (mute) await api.groups.mute(batchId, member.userId, { minutes, reason });
      else await api.groups.unmute(batchId, member.userId);
      setMuting(null);
      setReason("");
      await load();
    } catch (e) {
      setError(toFormFailure(e).message);
    }
  }

  return (
    <SectionCard title={members ? `Members (${members.length})` : "Members"}>
      {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
      {!members && !error && <Skeleton className="h-24 w-full" />}
      <ul className="flex max-h-96 flex-col gap-3 overflow-y-auto">
        {sorted.map((m) => (
          <li key={m.membershipId} className="flex flex-col gap-2">
            <div className="flex items-center gap-3">
              <UserAvatar name={m.name} src={null} className="size-8" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.name}</p>
                <p className="text-xs text-muted-foreground">
                  {m.memberRole === "primary_instructor"
                    ? "Lead instructor"
                    : m.memberRole === "assistant_instructor"
                      ? "Assistant"
                      : "Student"}
                  {isMuted(m) && " · Muted"}
                  {m.subscriptionActive === false && " · No active subscription"}
                </p>
              </div>
              {/* Instructors moderate students; admins moderate anyone (the server checks again). */}
              {canModerate &&
                (isAdmin || m.memberRole === "student") &&
                (isMuted(m) ? (
                  <Button variant="ghost" size="xs" onClick={() => toggleMute(m, false)}>
                    Unmute
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    onClick={() => setMuting(muting === m.userId ? null : m.userId)}
                  >
                    <VolumeX aria-hidden="true" />
                    <span className="sr-only">Mute {m.name}</span>
                  </Button>
                ))}
            </div>
            {muting === m.userId && (
              <form
                className="flex flex-col gap-2 rounded-lg border p-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void toggleMute(m, true);
                }}
              >
                <label className="text-xs font-medium" htmlFor={`mute-${m.userId}`}>
                  Mute {m.name} for
                </label>
                <select
                  id={`mute-${m.userId}`}
                  className="h-8 rounded-md border bg-transparent px-2 text-sm"
                  value={minutes}
                  onChange={(e) => setMinutes(Number(e.target.value))}
                >
                  {MUTE_OPTIONS.map((o) => (
                    <option key={o.minutes} value={o.minutes}>
                      {o.label}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label="Reason"
                  placeholder="Reason (shown in the batch history)"
                  value={reason}
                  minLength={3}
                  required
                  onChange={(e) => setReason(e.target.value)}
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" size="xs" onClick={() => setMuting(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" size="xs">
                    Mute
                  </Button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
