import { useParticipants } from "@livekit/react-native";
import type { ClassDetail, ClassJoin, ParticipantActionRequest } from "@repo/contracts";
import { RoomEvent, type Participant } from "livekit-client";
import { useState } from "react";
import { Alert, FlatList, Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText, Button, Notice } from "@/components/ui";
import { api } from "@/lib/api";
import { describeError } from "@/lib/errors";
import { useAppTheme } from "@/lib/theme";
import { sortPeople } from "./arrange";
import { useIsRecording, useRoomRevision, useSpotlight } from "./room-hooks";

/**
 * Who is in the class. Hosts also get the moderation actions the server allows them; every
 * action is an API call the server authorises and applies through LiveKit.
 */
export function PeopleSheet({
  visible,
  onClose,
  join,
  detail,
  onDetail,
}: {
  visible: boolean;
  onClose: () => void;
  join: ClassJoin;
  detail: ClassDetail;
  onDetail: (detail: ClassDetail) => void;
}) {
  const { colors, spacing } = useAppTheme();
  const participants = useParticipants();
  useRoomRevision([RoomEvent.ParticipantAttributesChanged]);
  const spotlight = useSpotlight();
  const recording = useIsRecording();
  const p = join.permissions;
  const host = p.role === "host" && p.canModerate;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(describeError(e).description);
    } finally {
      setBusy(false);
    }
  }

  const act = (person: Participant, body: ParticipantActionRequest) =>
    run(() => api.classes.participant(detail.id, person.identity, body));

  const consentGranted = detail.viewer.recordingConsent === "granted";

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView
        style={{ flex: 1, backgroundColor: colors.background }}
        edges={["top", "bottom", "left", "right"]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", padding: spacing.lg }}>
          <AppText variant="heading" style={{ flex: 1 }}>
            People ({participants.length})
          </AppText>
          <Button label="Done" variant="ghost" size="sm" onPress={onClose} />
        </View>
        {error ? (
          <View style={{ paddingHorizontal: spacing.lg }}>
            <Notice tone="danger" title={error} />
          </View>
        ) : null}
        {host ? (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: spacing.sm,
              paddingHorizontal: spacing.lg,
            }}
          >
            <Button
              label="Lower all hands"
              size="sm"
              variant="outline"
              disabled={busy}
              onPress={() =>
                void run(() => api.classes.control(detail.id, { action: "lower_all_hands" }))
              }
            />
            {p.canUseAdvancedControls ? (
              <Button
                label="Mute everyone"
                size="sm"
                variant="outline"
                disabled={busy}
                onPress={() =>
                  void run(() => api.classes.control(detail.id, { action: "mute_all" }))
                }
              />
            ) : null}
            <Button
              label={detail.locked ? "Unlock class" : "Lock class"}
              size="sm"
              variant="outline"
              disabled={busy}
              onPress={() =>
                void run(async () =>
                  onDetail(
                    await api.classes.control(detail.id, {
                      action: "lock",
                      locked: !detail.locked,
                    }),
                  ),
                )
              }
            />
            {p.canRecord ? (
              <Button
                label={recording ? "Stop recording" : "Start recording"}
                size="sm"
                variant={recording ? "destructive" : "outline"}
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await api.classes.recording(detail.id, recording ? "stop" : "start");
                    onDetail(await api.classes.get(detail.id));
                  })
                }
              />
            ) : null}
            {spotlight ? (
              <Button
                label="Remove spotlight"
                size="sm"
                variant="outline"
                disabled={busy}
                onPress={() =>
                  void run(() =>
                    api.classes.control(detail.id, { action: "spotlight", userId: null }),
                  )
                }
              />
            ) : null}
          </View>
        ) : null}
        {!host && detail.mode === "premium" ? (
          <View style={{ padding: spacing.lg, gap: spacing.sm }}>
            <AppText tone="muted">
              {consentGranted
                ? "You agreed to be recorded in this class."
                : "You haven't agreed to be recorded. If the class is recorded, you watch privately."}
            </AppText>
            <Button
              label={consentGranted ? "Withdraw consent" : "Agree to be recorded"}
              size="sm"
              variant="outline"
              disabled={busy}
              // Changing consent during a recording reconnects you with the right visibility.
              onPress={() =>
                void run(async () =>
                  onDetail(await api.classes.setRecordingConsent(detail.id, !consentGranted)),
                )
              }
            />
          </View>
        ) : null}
        <FlatList
          data={sortPeople(participants)}
          keyExtractor={(person) => person.identity}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
          renderItem={({ item: person }) => {
            const isHost = person.attributes.role === "host";
            const hand = !!person.attributes.hand;
            const name = person.name || person.identity;
            return (
              <View style={{ gap: spacing.xs }}>
                <AppText variant="bodyStrong">
                  {name}
                  {person.isLocal ? " (you)" : ""}
                  {isHost ? " · Instructor" : ""}
                  {hand ? " · ✋ Hand raised" : ""}
                </AppText>
                {host && !isHost && !person.isLocal ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.xs }}>
                    {hand ? (
                      <Button
                        label="Lower hand"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onPress={() => void act(person, { action: "lower_hand" })}
                      />
                    ) : null}
                    {person.isMicrophoneEnabled ? (
                      <Button
                        label="Mute"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onPress={() => void act(person, { action: "mute", source: "microphone" })}
                      />
                    ) : null}
                    {p.mode !== "regular" ? (
                      <Button
                        label={spotlight === person.identity ? "Remove spotlight" : "Spotlight"}
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onPress={() =>
                          void run(() =>
                            api.classes.control(detail.id, {
                              action: "spotlight",
                              userId: spotlight === person.identity ? null : person.identity,
                            }),
                          )
                        }
                      />
                    ) : null}
                    <Button
                      label="Remove"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onPress={() =>
                        Alert.alert("Remove from class?", `${name} will be disconnected.`, [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Remove",
                            style: "destructive",
                            onPress: () => void act(person, { action: "remove" }),
                          },
                        ])
                      }
                    />
                  </View>
                ) : null}
              </View>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}
