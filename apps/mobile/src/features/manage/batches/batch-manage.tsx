import type { BatchMember, BatchSchedule, BatchSession } from "@repo/contracts";
import { router } from "expo-router";
import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, View } from "react-native";
import {
  ActionSheet,
  AppText,
  Button,
  ErrorState,
  ListGroup,
  ListRow,
  LoadingState,
  Notice,
  StatusBadge,
} from "@/components/ui";
import { MODE_LABEL } from "@/features/classes/mode";
import { useOnRefocus } from "@/features/system/use-foreground";
import { api } from "@/lib/api";
import { addDays, formatIsoDate, toIsoDate } from "@/lib/calendar";
import { describeError } from "@/lib/errors";
import { formatClock, formatDateTime, formatWeekdays } from "@/lib/format";
import { useAppTheme } from "@/lib/theme";
import { useApiQuery } from "@/lib/use-api-query";
import { LEVEL_LABEL } from "../labels";

const DAY = 24 * 60 * 60 * 1000;

type Pick =
  { kind: "student"; member: BatchMember } | { kind: "schedule"; schedule: BatchSchedule } | null;

/**
 * One batch for whoever runs it: its teachers, students, weekly schedule and classes. Admins
 * see everything; the batch's teachers get students, schedule and attendance (server rules).
 */
export function BatchManage({ batchId }: { batchId: string }) {
  const { colors, spacing } = useAppTheme();
  const load = useCallback(async () => {
    const now = Date.now();
    const [batch, members, sessions] = await Promise.all([
      api.batches.get(batchId),
      api.batches.members(batchId),
      api.batches.sessions(batchId, {
        from: new Date(now - 7 * DAY).toISOString(),
        to: new Date(now + 21 * DAY).toISOString(),
      }),
    ]);
    return { batch, members, sessions, now, today: toIsoDate(new Date(now)) };
  }, [batchId]);
  const { data, error, reload, refresh, refreshing } = useApiQuery(load);
  useOnRefocus(reload);
  const [pick, setPick] = useState<Pick>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (error && !data)
    return <ErrorState title={error.title} description={error.description} onRetry={reload} />;
  if (!data) return <LoadingState label="Loading batch" />;

  const { batch, members, sessions, now, today } = data;
  const admin = batch.viewerRole === "admin";
  const students = members.filter((m) => m.memberRole === "student");
  const upcoming = sessions.filter((s) => new Date(s.endsAt).getTime() >= now);
  const past = sessions.filter((s) => new Date(s.endsAt).getTime() < now).reverse();
  const rules = batch.schedules.filter((s) => !s.validUntil || s.validUntil >= today);

  async function run(action: () => Promise<unknown>) {
    setActionError(null);
    try {
      await action();
      reload();
    } catch (e) {
      setActionError(describeError(e).description);
    }
  }

  const openClass = (s: BatchSession) =>
    router.push({ pathname: "/classes/[classId]", params: { classId: s.id } });

  return (
    <ScrollView
      contentContainerStyle={{
        padding: spacing.lg,
        gap: spacing.xl,
        paddingBottom: spacing["3xl"],
      }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={refresh}
          tintColor={colors.primaryStrong}
        />
      }
    >
      <View style={{ gap: spacing.xs }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <AppText variant="title" style={{ flex: 1 }} testID="batch-title">
            {batch.name}
          </AppText>
          <StatusBadge status={batch.status} />
        </View>
        <AppText tone="muted">
          {batch.activeStudents} of {batch.capacity} students · {MODE_LABEL[batch.defaultMode]}
          {batch.level ? ` · ${LEVEL_LABEL[batch.level]}` : ""} · {batch.timeZone}
        </AppText>
        {batch.description ? <AppText>{batch.description}</AppText> : null}
        <View style={{ flexDirection: "row", marginTop: spacing.sm }}>
          <Button
            label="Edit details"
            size="sm"
            variant="outline"
            onPress={() =>
              router.push({ pathname: "/manage/batches/[batchId]/edit", params: { batchId } })
            }
            testID="batch-edit"
          />
        </View>
      </View>

      {actionError ? (
        <Notice tone="danger" title={actionError} testID="batch-action-error" />
      ) : null}

      <ListGroup title="Teachers">
        <ListRow
          icon="person-outline"
          label={batch.primaryInstructor?.name ?? "No main teacher yet"}
          value={batch.primaryInstructor ? "Main" : null}
        />
        {batch.assistantInstructors.map((a) => (
          <ListRow key={a.id} icon="people-outline" label={a.name} value="Assistant" />
        ))}
        {admin ? (
          <ListRow
            icon="create-outline"
            label="Change teachers"
            onPress={() =>
              router.push({ pathname: "/manage/batches/[batchId]/teachers", params: { batchId } })
            }
            testID="batch-teachers"
          />
        ) : null}
      </ListGroup>

      <ListGroup title={`Students (${students.length})`}>
        {students.map((m) => (
          <ListRow
            key={m.userId}
            icon="person-circle-outline"
            label={m.name}
            value={m.subscriptionActive === false ? "No membership" : (m.email ?? null)}
            onPress={() => setPick({ kind: "student", member: m })}
            testID={`batch-student-${m.userId}`}
          />
        ))}
        <ListRow
          icon="person-add-outline"
          label="Add a student"
          onPress={() =>
            router.push({ pathname: "/manage/batches/[batchId]/add-student", params: { batchId } })
          }
          testID="batch-add-student"
        />
      </ListGroup>

      <ListGroup title="Weekly schedule">
        {rules.map((r) => (
          <ListRow
            key={r.id}
            icon="repeat-outline"
            label={`${formatWeekdays(r.weekdays)} · ${formatClock(r.startTime)}`}
            value={`${r.durationMinutes} min${r.validUntil ? ` · until ${formatIsoDate(r.validUntil)}` : ""}`}
            onPress={() => setPick({ kind: "schedule", schedule: r })}
            testID={`batch-rule-${r.id}`}
          />
        ))}
        <ListRow
          icon="add-circle-outline"
          label="Add to the schedule"
          onPress={() =>
            router.push({ pathname: "/manage/batches/[batchId]/schedule", params: { batchId } })
          }
          testID="batch-add-schedule"
        />
      </ListGroup>

      <ListGroup title="Coming up">
        {upcoming.length === 0 ? (
          <ListRow icon="calendar-outline" label="No classes in the next three weeks" />
        ) : (
          upcoming.map((s) => (
            <ListRow
              key={s.id}
              icon={s.status === "live" ? "radio-outline" : "calendar-outline"}
              label={formatDateTime(s.startsAt)}
              value={
                s.status === "live"
                  ? "Live now"
                  : s.status === "cancelled"
                    ? "Cancelled"
                    : MODE_LABEL[s.mode]
              }
              onPress={() => openClass(s)}
              testID={`batch-class-${s.id}`}
            />
          ))
        )}
      </ListGroup>

      {past.length > 0 ? (
        <ListGroup title="Attendance, last 7 days">
          {past.map((s) => (
            <ListRow
              key={s.id}
              icon="checkmark-done-outline"
              label={formatDateTime(s.startsAt)}
              value={s.status === "cancelled" ? "Cancelled" : "Attendance"}
              onPress={() =>
                router.push({
                  pathname: "/manage/classes/[classId]/attendance",
                  params: { classId: s.id },
                })
              }
            />
          ))}
        </ListGroup>
      ) : null}

      <ActionSheet
        visible={pick?.kind === "student"}
        onClose={() => setPick(null)}
        title={pick?.kind === "student" ? pick.member.name : undefined}
        description={
          pick?.kind === "student" && pick.member.subscriptionActive === false
            ? "Their membership isn't active, so they can't join classes until it is."
            : undefined
        }
        actions={
          pick?.kind === "student"
            ? [
                {
                  label: "Remove from batch",
                  icon: "person-remove-outline",
                  destructive: true,
                  onPress: () => {
                    const id = pick.member.userId;
                    void run(() => api.batches.removeStudent(batchId, id));
                  },
                  testID: "batch-student-remove",
                },
              ]
            : []
        }
      />
      <ActionSheet
        visible={pick?.kind === "schedule"}
        onClose={() => setPick(null)}
        title={
          pick?.kind === "schedule"
            ? `${formatWeekdays(pick.schedule.weekdays)} · ${formatClock(pick.schedule.startTime)}`
            : undefined
        }
        description="Ending a rule cancels its classes after the last day you keep."
        actions={
          pick?.kind === "schedule"
            ? [
                {
                  label: "End after today",
                  icon: "stop-circle-outline",
                  destructive: true,
                  onPress: () => {
                    const id = pick.schedule.id;
                    void run(() => api.batches.endSchedule(batchId, id, toIsoDate(new Date())));
                  },
                  testID: "batch-rule-end-today",
                },
                {
                  label: "End after next week",
                  icon: "calendar-outline",
                  onPress: () => {
                    const id = pick.schedule.id;
                    void run(() =>
                      api.batches.endSchedule(batchId, id, addDays(toIsoDate(new Date()), 7)),
                    );
                  },
                },
              ]
            : []
        }
      />
    </ScrollView>
  );
}
