"use client";

import type { GroupSummary } from "@repo/contracts";
import { Lock, MessagesSquare } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/common/empty-state";
import { toFormFailure } from "@/components/forms/api-error";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatRelativeTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const REFRESH_MS = 20_000;

/** The caller's batch groups, newest activity first, with unread counts. Refreshes while open. */
export function GroupInbox({ hrefBase }: { hrefBase: string }) {
  const [groups, setGroups] = useState<GroupSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    const load = () =>
      api.groups
        .list()
        .then((list) => {
          if (cancelled) return;
          setGroups(list);
          setNow(new Date());
          setError(null);
        })
        .catch((e) => !cancelled && setError(toFormFailure(e).message));
    void load();
    const timer = setInterval(() => document.visibilityState === "visible" && load(), REFRESH_MS);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  if (error && !groups) return <p className="text-sm text-destructive">{error}</p>;
  if (!groups)
    return (
      <div className="flex flex-col gap-3" aria-busy="true">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    );
  if (groups.length === 0)
    return (
      <Card className="p-8">
        <EmptyState
          icon={MessagesSquare}
          title="No groups yet"
          description="When you join a batch, its group appears here."
        />
      </Card>
    );

  return (
    <ul className="flex flex-col gap-3">
      {groups.map((g) => {
        const locked = g.access === "subscription_required";
        return (
          <li key={g.batchId}>
            <Link
              href={`${hrefBase}/${g.batchId}`}
              className="flex items-center gap-4 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50"
            >
              <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary-strong">
                {locked ? (
                  <Lock aria-hidden="true" className="size-5" />
                ) : (
                  <MessagesSquare aria-hidden="true" className="size-5" />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn("truncate font-medium", g.unreadCount > 0 && "font-semibold")}
                  >
                    {g.name}
                  </span>
                  {g.lastMessage && (
                    <time
                      dateTime={g.lastMessage.createdAt}
                      className="shrink-0 text-xs text-muted-foreground"
                    >
                      {formatRelativeTime(g.lastMessage.createdAt, now)}
                    </time>
                  )}
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate text-sm text-muted-foreground">
                    {locked
                      ? "Subscribe to read and join the conversation"
                      : g.lastMessage
                        ? `${g.lastMessage.authorName}: ${g.lastMessage.preview}`
                        : `${g.memberCount} members · no messages yet`}
                  </span>
                  {g.unreadCount > 0 && !locked && (
                    <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-semibold text-primary-foreground">
                      <span className="sr-only">Unread messages: </span>
                      {g.unreadCount > 99 ? "99+" : g.unreadCount}
                    </span>
                  )}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
