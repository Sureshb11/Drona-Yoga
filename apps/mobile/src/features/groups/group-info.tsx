import type { BatchMember } from "@repo/contracts";
import { useCallback, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  TextField,
} from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

const ROLE = {
  primary_instructor: "Lead instructor",
  assistant_instructor: "Assistant",
  student: "Student",
};

/** Announcements, members and (for instructors and admins) announcing and muting. */
export function GroupInfo({ batchId }: { batchId: string }) {
  const { spacing } = useAppTheme();
  const { data, error, reload } = useApiQuery(
    useCallback(async () => {
      const [detail, announcements, members] = await Promise.all([
        api.groups.detail(batchId),
        api.groups.announcements(batchId),
        api.batches.members(batchId),
      ]);
      return { detail, announcements, members };
    }, [batchId]),
  );

  if (error)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState />;
  const { detail, announcements, members } = data;
  const { viewer } = detail;
  const isMuted = (m: BatchMember) => !!m.mutedUntil && new Date(m.mutedUntil) > new Date();
  const canMute = (m: BatchMember) =>
    viewer.canModerate && (viewer.role === "admin" || m.memberRole === "student");

  function mute(member: BatchMember) {
    const run = async (minutes: number) => {
      try {
        await api.groups.mute(batchId, member.userId, {
          minutes,
          reason: "Muted from the mobile app",
        });
        reload();
      } catch (e) {
        const err = describeError(e);
        Alert.alert(err.title, err.description);
      }
    };
    Alert.alert(`Mute ${member.name}?`, "They can still read the group.", [
      { text: "1 hour", onPress: () => run(60) },
      { text: "1 day", onPress: () => run(24 * 60) },
      { text: "Cancel", style: "cancel" },
    ]);
  }

  async function unmute(member: BatchMember) {
    try {
      await api.groups.unmute(batchId, member.userId);
      reload();
    } catch (e) {
      const err = describeError(e);
      Alert.alert(err.title, err.description);
    }
  }

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="title">{detail.group.name}</AppText>
        <AppText tone="muted">
          {detail.group.memberCount} members
          {detail.group.postingMode === "instructors" ? " · Only instructors can post" : ""}
        </AppText>
      </View>
      {viewer.canAnnounce ? <AnnounceForm batchId={batchId} onPublished={reload} /> : null}
      <Card>
        <AppText variant="heading">Announcements</AppText>
        {announcements.length === 0 ? <AppText tone="muted">No announcements yet.</AppText> : null}
        {announcements.slice(0, 10).map((a) => (
          <View key={a.id} style={{ gap: 2 }}>
            <AppText variant="bodyStrong">
              {a.pinned ? "📌 " : ""}
              {a.title}
            </AppText>
            <AppText>{a.body}</AppText>
            <AppText variant="caption" tone="muted">
              {a.author.name} · {formatDateTime(a.publishedAt)}
            </AppText>
          </View>
        ))}
      </Card>
      <Card>
        <AppText variant="heading">Members</AppText>
        {members.map((m) => (
          <View
            key={m.membershipId}
            style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}
          >
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{m.name}</AppText>
              <AppText variant="caption" tone="muted">
                {ROLE[m.memberRole]}
                {isMuted(m) ? " · Muted" : ""}
              </AppText>
            </View>
            {canMute(m) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={isMuted(m) ? `Unmute ${m.name}` : `Mute ${m.name}`}
                onPress={() => (isMuted(m) ? unmute(m) : mute(m))}
                hitSlop={8}
              >
                <AppText variant="label" tone="brand">
                  {isMuted(m) ? "Unmute" : "Mute"}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ))}
      </Card>
    </Screen>
  );
}

function AnnounceForm({ batchId, onPublished }: { batchId: string; onPublished: () => void }) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  async function publish() {
    setBusy(true);
    try {
      await api.groups.announce(batchId, { title: title.trim(), body: body.trim(), pinned: true });
      setTitle("");
      setBody("");
      onPublished();
    } catch (e) {
      const err = describeError(e);
      Alert.alert(err.title, err.description);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <AppText variant="heading">New announcement</AppText>
      <TextField label="Title" value={title} onChangeText={setTitle} maxLength={120} />
      <TextField
        label="Message"
        value={body}
        onChangeText={setBody}
        multiline
        maxLength={4000}
        style={{ minHeight: 96, paddingTop: 12 }}
      />
      <Button
        label="Publish and notify"
        loading={busy}
        disabled={!title.trim() || !body.trim()}
        onPress={publish}
      />
    </Card>
  );
}
