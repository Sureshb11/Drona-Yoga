import { router } from "expo-router";
import { useCallback } from "react";
import { View } from "react-native";
import {
  AppText,
  Button,
  Card,
  ErrorState,
  LoadingState,
  Screen,
  StatusBadge,
} from "@/components/ui";
import { api } from "@/lib/api";
import { formatClock, formatDateTime, formatWeekdays } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";

/** A batch: instructors, weekly schedule and the next classes. Managed on the web dashboard. */
export function BatchDetail({ batchId }: { batchId: string }) {
  const { spacing } = useAppTheme();
  const { data, error, reload } = useApiQuery(
    useCallback(async () => {
      const from = new Date();
      const to = new Date(from.getTime() + 14 * 86_400_000);
      const [batch, sessions] = await Promise.all([
        api.batches.get(batchId),
        api.batches.sessions(batchId, { from: from.toISOString(), to: to.toISOString() }),
      ]);
      return { batch, sessions };
    }, [batchId]),
  );

  if (error)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState />;
  const { batch, sessions } = data;

  return (
    <Screen>
      <View style={{ gap: spacing.xs }}>
        <AppText variant="title">{batch.name}</AppText>
        <StatusBadge status={batch.status} />
        {batch.description ? <AppText tone="muted">{batch.description}</AppText> : null}
      </View>
      <Button
        label="Open group chat"
        onPress={() => router.push({ pathname: "/groups/[batchId]", params: { batchId } })}
      />
      <Card>
        <AppText variant="heading">Instructors</AppText>
        <AppText>{batch.primaryInstructor?.name ?? "To be announced"} · Lead</AppText>
        {batch.assistantInstructors.map((a) => (
          <AppText key={a.id}>{a.name} · Assistant</AppText>
        ))}
      </Card>
      <Card>
        <AppText variant="heading">Weekly schedule</AppText>
        {batch.schedules.length === 0 ? <AppText tone="muted">No schedule yet.</AppText> : null}
        {batch.schedules.map((s) => (
          <AppText key={s.id}>
            {formatWeekdays(s.weekdays)} · {formatClock(s.startTime)} · {s.durationMinutes} min
          </AppText>
        ))}
        <AppText variant="caption" tone="muted">
          Times shown in {batch.timeZone}. Your class list below uses your phone&apos;s time zone.
        </AppText>
      </Card>
      <Card>
        <AppText variant="heading">Next two weeks</AppText>
        {sessions.length === 0 ? <AppText tone="muted">No classes scheduled.</AppText> : null}
        {sessions.map((s) => (
          <View
            key={s.id}
            style={{ flexDirection: "row", justifyContent: "space-between", gap: spacing.sm }}
          >
            <AppText style={{ flex: 1 }}>{formatDateTime(s.startsAt)}</AppText>
            <StatusBadge status={s.status} />
          </View>
        ))}
      </Card>
      <AppText variant="caption" tone="muted">
        {batch.activeStudents} of {batch.capacity} places filled.
      </AppText>
    </Screen>
  );
}
