import {
  ApiError,
  mergeAnnouncements,
  mergeMessages,
  messageOrder,
  runGroupFeed,
} from "@repo/api-client";
import type { GroupAnnouncement, GroupDetail, GroupMessage } from "@repo/contracts";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { api } from "@/lib/api";

export type ChatStatus =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "locked" | "missing" | "error"; message: string };

/**
 * A batch group on mobile: history, permissions and the long-poll feed. The feed pauses while
 * the app is in the background and resumes from the last server time, so nothing is missed.
 * Messages live on the server; this hook only mirrors them.
 */
export function useGroupChat(batchId: string) {
  const [status, setStatus] = useState<ChatStatus>({ kind: "loading" });
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [messages, setMessages] = useState<GroupMessage[]>([]);
  const [announcements, setAnnouncements] = useState<GroupAnnouncement[]>([]);
  const [olderCursor, setOlderCursor] = useState<string | null>(null);
  const [connected, setConnected] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const since = useRef<string | null>(null);

  const applyMessages = useCallback(
    (incoming: GroupMessage[]) => setMessages((current) => mergeMessages(current, incoming)),
    [],
  );
  const markRead = useCallback(() => {
    api.groups.markRead(batchId).catch(() => undefined);
  }, [batchId]);

  useEffect(() => {
    let feed: AbortController | null = null;
    let disposed = false;

    const startFeed = () => {
      if (disposed || feed || !since.current || AppState.currentState !== "active") return;
      const controller = new AbortController();
      feed = controller;
      void runGroupFeed({
        client: api,
        batchId,
        since: since.current,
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
        onAccessLost: (error) =>
          setStatus({
            kind: error.code === "SUBSCRIPTION_REQUIRED" ? "locked" : "missing",
            message: error.message,
          }),
      }).then((last) => {
        since.current = last;
        if (feed === controller) feed = null;
      });
    };
    const stopFeed = () => {
      feed?.abort();
      feed = null;
    };

    (async () => {
      try {
        const [groupDetail, page] = await Promise.all([
          api.groups.detail(batchId),
          api.groups.messages(batchId, { limit: 50 }),
        ]);
        if (disposed) return;
        setDetail(groupDetail);
        setAnnouncements(groupDetail.announcements);
        setMessages([...page.data].sort(messageOrder));
        setOlderCursor(page.page.nextCursor);
        setStatus({ kind: "ready" });
        since.current = groupDetail.serverTime;
        markRead();
        startFeed();
      } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && error.code === "SUBSCRIPTION_REQUIRED") {
          setStatus({ kind: "locked", message: error.message });
        } else if (error instanceof ApiError && error.code === "NOT_FOUND") {
          setStatus({ kind: "missing", message: "This group isn't available to you." });
        } else {
          setStatus({ kind: "error", message: "We couldn't load this group." });
        }
      }
    })();

    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") startFeed();
      else stopFeed();
    });
    return () => {
      disposed = true;
      subscription.remove();
      stopFeed();
    };
  }, [batchId, applyMessages, markRead, reloadKey]);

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
    status,
    detail,
    messages,
    announcements,
    connected,
    hasOlder: olderCursor !== null,
    loadOlder,
    refreshDetail,
    applyMessages,
    retry: () => {
      setStatus({ kind: "loading" });
      setReloadKey((k) => k + 1);
    },
  };
}
