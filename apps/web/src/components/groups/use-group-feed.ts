"use client";

import {
  ApiError,
  mergeAnnouncements,
  mergeMessages,
  messageOrder,
  runGroupFeed,
} from "@repo/api-client";
import type { GroupAnnouncement, GroupDetail, GroupMessage } from "@repo/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

export type FeedState =
  | { status: "loading" }
  | { status: "locked" | "missing" | "error"; message: string }
  | { status: "ready" };

/**
 * A batch group's live state: the detail (permissions), message history (oldest first) and the
 * long-poll feed that keeps both current. Messages are persisted server-side; this only mirrors.
 */
export function useGroupFeed(batchId: string) {
  const [state, setState] = useState<FeedState>({ status: "loading" });
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [announcements, setAnnouncements] = useState<GroupAnnouncement[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const markRead = useCallback(() => {
    if (readTimer.current) clearTimeout(readTimer.current);
    readTimer.current = setTimeout(() => {
      if (document.visibilityState === "visible") api.groups.markRead(batchId).catch(() => {});
    }, 500);
  }, [batchId]);

  const applyMessages = useCallback(
    (incoming: GroupMessage[]) => setMessages((current) => mergeMessages(current, incoming)),
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    let since = "";

    async function load() {
      try {
        const [groupDetail, page] = await Promise.all([
          api.groups.detail(batchId),
          api.groups.messages(batchId, { limit: 50 }),
        ]);
        if (controller.signal.aborted) return;
        setDetail(groupDetail);
        setAnnouncements(groupDetail.announcements);
        setMessages([...page.data].sort(messageOrder));
        setOlderCursor(page.page.nextCursor);
        setState({ status: "ready" });
        since = groupDetail.serverTime;
        markRead();
        return true;
      } catch (error) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError && error.code === "SUBSCRIPTION_REQUIRED") {
          setState({ status: "locked", message: error.message });
        } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
          setState({
            status: "missing",
            message: "This group doesn't exist or you're not a member.",
          });
        } else {
          setState({ status: "error", message: "We couldn't load this group. Please try again." });
        }
        return false;
      }
    }

    function poll() {
      return runGroupFeed({
        client: api,
        batchId,
        since,
        signal: controller.signal,
        onConnectionChange: setConnected,
        onUpdates: (updates) => {
          if (updates.messages.length > 0) {
            applyMessages(updates.messages);
            if (updates.messages.some((m) => !m.mine)) markRead();
          }
          if (updates.announcements.length > 0) {
            setAnnouncements((current) => mergeAnnouncements(current, updates.announcements));
          }
        },
        // Access can change mid-session (removed, subscription lapsed): stop and say so.
        onAccessLost: (error) =>
          setState({
            status: error.code === "SUBSCRIPTION_REQUIRED" ? "locked" : "missing",
            message: error.message,
          }),
      });
    }

    load().then((ok) => {
      if (ok) void poll();
    });
    return () => {
      controller.abort();
      if (readTimer.current) clearTimeout(readTimer.current);
    };
  }, [batchId, applyMessages, markRead]);

  const loadOlder = useCallback(async () => {
    if (!olderCursor) return;
    const page = await api.groups.messages(batchId, { limit: 50, cursor: olderCursor });
    applyMessages(page.data);
    setOlderCursor(page.page.nextCursor);
  }, [batchId, olderCursor, applyMessages]);

  const refreshDetail = useCallback(async () => {
    const next = await api.groups.detail(batchId);
    setDetail(next);
    setAnnouncements((current) => mergeAnnouncements(current, next.announcements));
  }, [batchId]);

  return {
    state,
    detail,
    messages,
    announcements,
    hasOlder: olderCursor !== null,
    connected,
    loadOlder,
    refreshDetail,
    /** Show a message the caller just sent or changed without waiting for the feed. */
    applyMessages,
    applyAnnouncement: (a: GroupAnnouncement) =>
      setAnnouncements((current) => mergeAnnouncements(current, [a])),
  };
}
