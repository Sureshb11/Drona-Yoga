import Ionicons from "@expo/vector-icons/Ionicons";
import { ApiError } from "@repo/api-client";
import type { GroupMessage } from "@repo/contracts";
import { ATTACHMENT_LIMITS } from "@repo/contracts";
import { Link, Stack, router } from "expo-router";
import { HeaderHeightContext } from "expo-router/react-navigation";
import { useContext, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  ActionSheet,
  AppText,
  Button,
  EmptyState,
  ErrorState,
  LoadingState,
  type SheetAction,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDateTime, formatDay, sameDay } from "@/lib/format";
import { haptics } from "@/lib/haptics";
import { useAppTheme } from "@/lib/theme";
import {
  checkPendingFile,
  openDocument,
  pickDocuments,
  pickImages,
  uploadPendingFile,
  type PendingFile,
} from "./attachments";
import { MessageBubble } from "./message-bubble";
import { useGroupChat } from "./use-group-chat";

type Row = { type: "message"; message: GroupMessage } | { type: "day"; key: string; label: string };

/**
 * A batch group chat. Every permission is decided by the server; the flags in `detail.viewer`
 * only choose which controls appear.
 */
export function ChatView({ batchId }: { batchId: string }) {
  const chat = useGroupChat(batchId);
  const { colors, spacing } = useAppTheme();
  const insets = useSafeAreaInsets();
  const headerHeight = useContext(HeaderHeightContext) ?? 0;
  const [authHeaders, setAuthHeaders] = useState<Record<string, string>>({});
  const [replyTo, setReplyTo] = useState<GroupMessage | null>(null);
  // The message whose actions sheet is open (long press).
  const [actionsFor, setActionsFor] = useState<GroupMessage | null>(null);

  useEffect(() => {
    api.authHeaders().then(setAuthHeaders, () => undefined);
  }, []);

  // Newest first for the inverted list, with a day label after each day's oldest message.
  const rows = useMemo(() => {
    const out: Row[] = [];
    const list = chat.messages;
    for (let i = list.length - 1; i >= 0; i--) {
      const m = list[i]!;
      out.push({ type: "message", message: m });
      const older = list[i - 1];
      if (!older || !sameDay(older.createdAt, m.createdAt)) {
        out.push({ type: "day", key: `day-${m.id}`, label: formatDay(m.createdAt) });
      }
    }
    return out;
  }, [chat.messages]);

  const title = chat.detail?.group.name ?? "";

  if (chat.status.kind === "loading") return <LoadingState label="Opening group" />;
  if (chat.status.kind !== "ready" || !chat.detail) {
    const locked = chat.status.kind === "locked";
    return (
      <>
        <Stack.Screen options={{ title: "Group" }} />
        {chat.status.kind === "error" ? (
          <ErrorState description={chat.status.message} onRetry={chat.retry} />
        ) : (
          <EmptyState
            title={locked ? "A subscription is needed" : "Group not available"}
            description={"message" in chat.status ? chat.status.message : undefined}
            action={
              <Button label="Back to groups" variant="outline" onPress={() => router.back()} />
            }
          />
        )}
      </>
    );
  }

  const { viewer } = chat.detail;
  const pinned = chat.announcements.find((a) => a.pinned);

  function actionsOf(m: GroupMessage): SheetAction[] {
    const canDelete = !m.deleted && (m.mine || viewer.canModerate);
    const actions: SheetAction[] = [];
    if (viewer.canPost)
      actions.push({ label: "Reply", icon: "arrow-undo-outline", onPress: () => setReplyTo(m) });
    if (canDelete)
      actions.push({
        label: m.mine ? "Delete" : "Remove",
        icon: "trash-outline",
        destructive: true,
        onPress: () => {
          void api.groups
            .remove(batchId, m.id)
            .then((removed) => chat.applyMessages([removed]))
            .catch((e: unknown) => {
              const err = describeError(e);
              Alert.alert(err.title, err.description);
            });
        },
      });
    return actions;
  }

  function messageActions(m: GroupMessage) {
    if (actionsOf(m).length === 0) return;
    haptics.select();
    setActionsFor(m);
  }

  return (
    <>
      <Stack.Screen
        options={{
          title,
          headerRight: () => (
            <Link
              href={{ pathname: "/groups/[batchId]/info", params: { batchId } }}
              accessibilityLabel="Group info"
              style={{ padding: 6 }}
            >
              <AppText variant="label" tone="brand">
                Info
              </AppText>
            </Link>
          ),
        }}
      />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        // Padding on both platforms: Android draws edge-to-edge, so the window no longer resizes
        // for the keyboard and the composer would sit behind it.
        behavior="padding"
        keyboardVerticalOffset={headerHeight}
      >
        {!chat.connected ? (
          <View style={{ backgroundColor: colors.muted, padding: spacing.xs }}>
            <AppText variant="caption" tone="muted" style={{ textAlign: "center" }}>
              Reconnecting…
            </AppText>
          </View>
        ) : null}
        {pinned ? (
          <Link href={{ pathname: "/groups/[batchId]/info", params: { batchId } }} asChild>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Pinned: ${pinned.title}`}
              style={({ pressed }) => ({
                flexDirection: "row",
                gap: spacing.sm,
                marginHorizontal: spacing.lg,
                marginTop: spacing.sm,
                padding: spacing.md,
                borderRadius: 18,
                backgroundColor: colors.accent,
                opacity: pressed ? 0.85 : 1,
              })}
            >
              <Ionicons
                name="pin"
                size={16}
                color={colors.accentForeground}
                style={{ marginTop: 2 }}
              />
              <View style={{ flex: 1 }}>
                <AppText
                  variant="label"
                  numberOfLines={1}
                  style={{ color: colors.accentForeground }}
                >
                  {pinned.title}
                </AppText>
                <AppText variant="caption" numberOfLines={2} style={{ color: colors.foreground }}>
                  {pinned.body}
                </AppText>
              </View>
            </Pressable>
          </Link>
        ) : null}
        <FlatList
          inverted
          data={rows}
          keyExtractor={(row) => (row.type === "day" ? row.key : row.message.id)}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.xs }}
          onEndReached={() => chat.hasOlder && chat.loadOlder().catch(() => undefined)}
          onEndReachedThreshold={0.3}
          ListEmptyComponent={
            <View style={{ transform: [{ scaleY: -1 }] }}>
              <EmptyState title="No messages yet" description="Say hello to your batch." />
            </View>
          }
          renderItem={({ item }) =>
            item.type === "day" ? (
              <View style={{ alignItems: "center", paddingVertical: spacing.sm }}>
                <AppText
                  variant="caption"
                  tone="muted"
                  style={{
                    fontWeight: "700",
                    paddingHorizontal: 10,
                    paddingVertical: 3,
                    borderRadius: 999,
                    backgroundColor: colors.muted,
                    overflow: "hidden",
                  }}
                >
                  {item.label}
                </AppText>
              </View>
            ) : (
              <MessageBubble
                message={item.message}
                authHeaders={authHeaders}
                onLongPress={() => messageActions(item.message)}
                onOpenDocument={(a) =>
                  openDocument(a).catch(() =>
                    Alert.alert("Couldn't open file", "Please try again in a moment."),
                  )
                }
              />
            )
          }
        />
        {viewer.canPost ? (
          <Composer
            batchId={batchId}
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSent={(m) => {
              setReplyTo(null);
              chat.applyMessages([m]);
            }}
            onBlocked={() => chat.refreshDetail().catch(() => undefined)}
            bottomInset={insets.bottom}
          />
        ) : (
          <View
            style={{
              borderTopWidth: 1,
              borderTopColor: colors.border,
              padding: spacing.lg,
              paddingBottom: spacing.lg + insets.bottom,
            }}
          >
            <AppText tone="muted" style={{ textAlign: "center" }} testID="posting-blocked">
              {viewer.postingBlockedReason ?? "You can read this group but not post in it."}
              {viewer.mutedUntil && new Date(viewer.mutedUntil) > new Date()
                ? `\nMuted until ${formatDateTime(viewer.mutedUntil)}.`
                : ""}
            </AppText>
          </View>
        )}
      </KeyboardAvoidingView>
      <ActionSheet
        visible={actionsFor !== null}
        onClose={() => setActionsFor(null)}
        title={actionsFor ? (actionsFor.mine ? "Your message" : actionsFor.author.name) : undefined}
        actions={actionsFor ? actionsOf(actionsFor) : []}
      />
    </>
  );
}

function Composer({
  batchId,
  replyTo,
  onCancelReply,
  onSent,
  onBlocked,
  bottomInset,
}: {
  batchId: string;
  replyTo: GroupMessage | null;
  onCancelReply: () => void;
  onSent: (message: GroupMessage) => void;
  onBlocked: () => void;
  bottomInset: number;
}) {
  const { colors, spacing } = useAppTheme();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const remaining = ATTACHMENT_LIMITS.maxPerMessage - files.length;

  function addFiles(chosen: PendingFile[]) {
    const problems = chosen.map(checkPendingFile).filter((p): p is string => p !== null);
    if (problems.length > 0) Alert.alert("Some files can't be sent", problems.join("\n"));
    setFiles((current) =>
      [...current, ...chosen.filter((f) => checkPendingFile(f) === null)].slice(
        0,
        ATTACHMENT_LIMITS.maxPerMessage,
      ),
    );
  }

  function attach() {
    Alert.alert("Attach", undefined, [
      { text: "Photo", onPress: () => pickImages(remaining).then(addFiles, () => undefined) },
      { text: "Document", onPress: () => pickDocuments(remaining).then(addFiles, () => undefined) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function send() {
    if (sending || (!body.trim() && files.length === 0)) return;
    setSending(true);
    try {
      const attachmentIds: string[] = [];
      for (const file of files) attachmentIds.push((await uploadPendingFile(batchId, file)).id);
      const message = await api.groups.post(batchId, {
        body: body.trim(),
        replyToId: replyTo?.id,
        attachmentIds,
      });
      setBody("");
      setFiles([]);
      onSent(message);
    } catch (e) {
      const err = describeError(e);
      Alert.alert(err.title, err.description);
      // Posting rights can change (muted, posting mode): refresh what the composer shows.
      if (e instanceof ApiError && e.code === "FORBIDDEN") onBlocked();
    } finally {
      setSending(false);
    }
  }

  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: colors.border,
        backgroundColor: colors.card,
        paddingHorizontal: spacing.md,
        paddingTop: spacing.sm,
        paddingBottom: spacing.sm + bottomInset,
        gap: spacing.xs,
      }}
    >
      {replyTo ? (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: spacing.sm,
            borderLeftWidth: 3,
            borderLeftColor: colors.primary,
            backgroundColor: colors.muted,
            padding: spacing.xs,
            paddingLeft: spacing.sm,
          }}
        >
          <View style={{ flex: 1 }}>
            <AppText variant="caption" style={{ fontWeight: "600" }}>
              Replying to {replyTo.mine ? "yourself" : replyTo.author.name}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {replyTo.body || "Attachment"}
            </AppText>
          </View>
          <Pressable onPress={onCancelReply} accessibilityLabel="Cancel reply" hitSlop={8}>
            <Ionicons name="close" size={18} color={colors.mutedForeground} />
          </Pressable>
        </View>
      ) : null}
      {files.length > 0 ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
          {files.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => setFiles((current) => current.filter((c) => c.key !== f.key))}
              accessibilityLabel={`Remove ${f.name}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                maxWidth: "100%",
                borderWidth: 1,
                borderColor: colors.border,
                borderRadius: 999,
                paddingHorizontal: spacing.sm,
                paddingVertical: 4,
              }}
            >
              <Ionicons
                name={f.kind === "image" ? "image-outline" : "document-text-outline"}
                size={14}
                color={colors.mutedForeground}
              />
              <AppText variant="caption" numberOfLines={1} style={{ flexShrink: 1 }}>
                {f.name}
              </AppText>
              <Ionicons name="close" size={14} color={colors.mutedForeground} />
            </Pressable>
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.xs }}>
        <Pressable
          onPress={attach}
          disabled={remaining <= 0}
          accessibilityRole="button"
          accessibilityLabel="Attach photos or documents"
          testID="composer-attach"
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 22,
            backgroundColor: colors.muted,
            opacity: remaining <= 0 ? 0.5 : 1,
          }}
        >
          <Ionicons name="add" size={24} color={colors.foreground} />
        </Pressable>
        <TextInput
          value={body}
          onChangeText={setBody}
          placeholder="Message your batch"
          placeholderTextColor={colors.mutedForeground}
          multiline
          maxLength={4000}
          accessibilityLabel="Message"
          testID="composer-input"
          style={{
            flex: 1,
            minHeight: 44,
            maxHeight: 120,
            borderWidth: 1,
            borderColor: colors.input,
            borderRadius: 22,
            paddingHorizontal: spacing.lg,
            paddingTop: 11,
            paddingBottom: 11,
            color: colors.foreground,
            backgroundColor: colors.background,
            fontSize: 16,
          }}
        />
        <Pressable
          onPress={send}
          disabled={sending || (!body.trim() && files.length === 0)}
          accessibilityRole="button"
          accessibilityLabel="Send message"
          accessibilityState={{ busy: sending }}
          testID="composer-send"
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 22,
            backgroundColor: colors.primary,
            opacity: sending || (!body.trim() && files.length === 0) ? 0.5 : 1,
          }}
        >
          {sending ? (
            <ActivityIndicator color={colors.primaryForeground} />
          ) : (
            <Ionicons name="arrow-up" size={22} color={colors.primaryForeground} />
          )}
        </Pressable>
      </View>
    </View>
  );
}
